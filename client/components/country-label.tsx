import { getCountry } from "@/lib/countries";

export function CountryLabel({ code }: { code?: string }) {
	const country = getCountry(code);
	if (!country) return null;

	return (
		<span className="inline-flex max-w-full min-w-0 items-center gap-1.5 text-xs font-normal text-white/65">
			<span aria-hidden>{country.flag}</span>
			<span className="truncate">{country.name}</span>
		</span>
	);
}
