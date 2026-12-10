"use client";

import * as React from "react";
import { Input } from "@/components/ui/input";
import { formatBrazilianPhone } from "@/lib/format";

export interface PhoneInputProps
  extends Omit<
    React.InputHTMLAttributes<HTMLInputElement>,
    "type" | "value" | "defaultValue"
  > {
  defaultValue?: string;
}

export function PhoneInput({
  defaultValue = "",
  onChange,
  placeholder = "(11) 99876-5432",
  ...props
}: PhoneInputProps) {
  const [value, setValue] = React.useState(() =>
    formatBrazilianPhone(defaultValue),
  );

  function handleChange(event: React.ChangeEvent<HTMLInputElement>) {
    const formatted = formatBrazilianPhone(event.target.value);
    setValue(formatted);
    onChange?.(event);
  }

  return (
    <Input
      {...props}
      type="tel"
      inputMode="tel"
      autoComplete="tel-national"
      maxLength={15}
      placeholder={placeholder}
      value={value}
      onChange={handleChange}
    />
  );
}
