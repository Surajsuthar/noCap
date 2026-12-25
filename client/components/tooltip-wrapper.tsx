"use client";

import { Tooltip, TooltipContent, TooltipTrigger } from "./ui/tooltip";
import type { ReactNode } from "react";

export const TooltipWrapper = ({
  children,
  content,
}: {
  children: ReactNode;
  content: string;
}) => {
  return (
    <Tooltip>
      <TooltipTrigger asChild>{children}</TooltipTrigger>
      <TooltipContent>
        <p>{content}</p>
      </TooltipContent>
    </Tooltip>
  );
};
