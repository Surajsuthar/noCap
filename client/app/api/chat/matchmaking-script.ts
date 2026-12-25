export const CHAT_STATE_SCRIPT = String.raw`
local prefix, command, id, owner, value, seed = unpack(ARGV)
local presence = prefix .. 'presence'
local time = redis.call('TIME')
local now = tonumber(time[1]) * 1000 + math.floor(tonumber(time[2]) / 1000)
local lease = 30000
local sequence = 0

local function key(guest)
  return prefix .. 'guest:' .. guest
end

local function queue(mode)
  -- Legacy video sessions already use the unqualified waiting key.
  if not mode or mode == 'video' then return prefix .. 'waiting' end
  return prefix .. 'waiting:' .. mode
end

local function active(guest)
  local expires = redis.call('ZSCORE', presence, guest)
  return expires and tonumber(expires) > now
end

local function emit(guest, node, event)
  local stream = prefix .. 'events:' .. node
  redis.call('XADD', stream, 'MAXLEN', '~', 20000, '*',
    'guest', guest, 'event', cjson.encode(event))
  redis.call('XTRIM', stream, 'MINID', '~', tostring(now - 90000) .. '-0')
  redis.call('PEXPIRE', stream, 90000)
end

local function enqueue(guest)
  local name, node, previous, mode, country = unpack(redis.call(
    'HMGET', key(guest), 'name', 'owner', 'previous', 'mode', 'country'))
  if not name or not active(guest) then return end
  local waiting = queue(mode)

  -- Check a bounded, randomly ordered pool of guests with live leases.
  local candidates = redis.call(
    'ZRANGEBYSCORE', waiting, '(' .. now, '+inf', 'LIMIT', 0, 16)
  if #candidates > 0 then
    local start = 1 + tonumber(redis.sha1hex(seed .. guest):sub(1, 6), 16) % #candidates
    for offset = 0, #candidates - 1 do
      local peer = candidates[(start + offset - 1) % #candidates + 1]
      local peerName, peerNode, peerPrevious, peerCountry = unpack(redis.call(
        'HMGET', key(peer), 'name', 'owner', 'previous', 'country'))
      if peer ~= guest and peerName and active(peer)
          and (peer ~= previous or peerPrevious ~= guest) then
        sequence = sequence + 1
        local hash = redis.sha1hex(seed .. ':' .. sequence)
        local room = hash:sub(1, 8) .. '-' .. hash:sub(9, 12)
          .. '-4' .. hash:sub(13, 15) .. '-8' .. hash:sub(16, 18)
          .. '-' .. hash:sub(19, 30)
        redis.call('ZREM', waiting, guest, peer)
        redis.call('HSET', key(guest), 'room', room, 'peer', peer)
        redis.call('HSET', key(peer), 'room', room, 'peer', guest)
        emit(peer, peerNode, {
          type = 'matched', roomId = room, name = peerName, country = peerCountry or nil,
          peerName = name, peerCountry = country or nil, initiator = false
        })
        emit(guest, node, {
          type = 'matched', roomId = room, name = name, country = country or nil,
          peerName = peerName, peerCountry = peerCountry or nil, initiator = true
        })
        return
      end
    end
  end

  redis.call('ZADD', waiting, redis.call('ZSCORE', presence, guest), guest)
  emit(guest, node, {
    type = 'waiting', name = name, country = country or nil, hasPreviousMatch = previous ~= false
  })
end

local function unpair(guest)
  local room, peer = unpack(redis.call('HMGET', key(guest), 'room', 'peer'))
  if not room then return end
  redis.call('HDEL', key(guest), 'room', 'peer')
  redis.call('HSET', key(guest), 'previous', peer)
  if redis.call('HGET', key(peer), 'room') == room then
    redis.call('HDEL', key(peer), 'room', 'peer')
    redis.call('HSET', key(peer), 'previous', guest)
    return peer
  end
end

local function remove(guest)
  local peer = unpair(guest)
  redis.call('ZREM', presence, guest)
  redis.call('ZREM', queue(redis.call('HGET', key(guest), 'mode')), guest)
  redis.call('DEL', key(guest))
  if peer then enqueue(peer) end
end

if command == 'count' then
  return redis.call('ZCOUNT', presence, '(' .. now, '+inf')
end

if command == 'reserve' then
  redis.call('HSET', key(id), 'owner', owner)
  redis.call('PEXPIRE', key(id), 15000)
  return 204
end

if command == 'renew' then
  local missing = {}
  for index = 7, #ARGV do
    local guest = ARGV[index]
    local node, name, peer, mode = unpack(redis.call(
      'HMGET', key(guest), 'owner', 'name', 'peer', 'mode'))
    if node ~= owner or (name and not active(guest)) then
      missing[#missing + 1] = guest
    elseif name then
      redis.call('ZADD', presence, now + lease, guest)
      local waiting = queue(mode)
      if redis.call('ZSCORE', waiting, guest) then
        redis.call('ZADD', waiting, now + lease, guest)
      end
      redis.call('PEXPIRE', key(guest), lease * 3)
      -- An expired peer may already have lost its hash during an outage.
      if peer and not active(peer) then
        unpair(guest)
        enqueue(guest)
      end
    end
  end

  local expired = redis.call('ZRANGEBYSCORE', presence, '-inf', now, 'LIMIT', 0, 128)
  for _, guest in ipairs(expired) do
    remove(guest)
  end
  -- Expired hashes may no longer indicate which mode their queue used.
  for _, mode in ipairs({ 'text', 'voice' }) do
    local waiting = queue(mode)
    local stale = redis.call(
      'ZRANGEBYSCORE', waiting, '-inf', now, 'LIMIT', 0, 128)
    if #stale > 0 then redis.call('ZREM', waiting, unpack(stale)) end
  end
  return missing
end

local node, name, mode = unpack(redis.call('HMGET', key(id), 'owner', 'name', 'mode'))
if command == 'leave' then
  if node then
    emit(id, node, { type = 'closed' })
    remove(id)
  end
  return 204
end

if not node or (name and not active(id)) then return 404 end

if command == 'join' and not name then
  redis.call('HSET', key(id), 'name', value, 'mode', ARGV[7])
  if ARGV[8] and ARGV[8] ~= '' then
    redis.call('HSET', key(id), 'country', ARGV[8])
  end
  redis.call('PEXPIRE', key(id), lease * 3)
  redis.call('ZADD', presence, now + lease, id)
  enqueue(id)
elseif command == 'skip' and redis.call('HGET', key(id), 'room') == value then
  local peer = unpair(id)
  enqueue(id)
  if peer then enqueue(peer) end
elseif command == 'message' then
  local room, peer = unpack(redis.call('HMGET', key(id), 'room', 'peer'))
  if mode ~= 'text' or room ~= value or not active(peer) then return 409 end
  local peerNode = redis.call('HGET', key(peer), 'owner')
  if not peerNode then return 409 end

  local window = tostring(math.floor(now / 10000))
  if redis.call('HGET', key(id), 'messageWindow') ~= window then
    redis.call('HSET', key(id), 'messageWindow', window, 'messages', 0)
  end
  if redis.call('HINCRBY', key(id), 'messages', 1) > 20 then return 429 end

  local event = { type = 'message', roomId = room, id = seed, text = ARGV[7], own = false }
  emit(peer, peerNode, event)
  event.own = true
  emit(id, node, event)
elseif command == 'signal' then
  if mode == 'text' then return 409 end
  local room, peer = unpack(redis.call('HMGET', key(id), 'room', 'peer'))
  if room == value and active(peer) then
    local window = tostring(math.floor(now / 10000))
    if redis.call('HGET', key(id), 'signalWindow') ~= window then
      redis.call('HSET', key(id), 'signalWindow', window, 'signals', 0)
    end
    if redis.call('HINCRBY', key(id), 'signals', 1) > 128 then return 429 end
    local payload = cjson.decode(ARGV[7])
    if mode == 'voice' and payload.description then
      local audio = false
      for media in payload.description.sdp:gmatch('\nm=([^%s]+)') do
        if media ~= 'audio' or audio then return 409 end
        audio = true
      end
      if not audio then return 409 end
    end
    local peerNode = redis.call('HGET', key(peer), 'owner')
    if peerNode then
      emit(peer, peerNode, {
        type = 'signal', roomId = room, payload = payload
      })
    end
  end
end

return 204
`;
