"use client";
import { useState } from "react";
import { ChevronDown } from "lucide-react";
import { getCountries, getCountryCallingCode, type CountryCode } from "libphonenumber-js";
import flags from "react-phone-number-input/flags";
import labels from "react-phone-number-input/locale/en";
import { cn } from "@/lib/utils";
import { DEFAULT_PHONE_COUNTRY, formatPhoneInput, toStoredPhone } from "@/lib/phone";
import { fieldId } from "./field-error";

/** East African neighbours first, then every other country by name. */
const NEARBY: CountryCode[] = [DEFAULT_PHONE_COUNTRY, "UG", "TZ", "RW"];
const countryName = (country: CountryCode) => labels[country] ?? country;
const OTHERS = getCountries()
  .filter((country) => !NEARBY.includes(country))
  .sort((a, b) => countryName(a).localeCompare(countryName(b)));

/**
 * A phone number input with a country picker, Kenya by default, that formats as you type:
 * "0717 176 167" for Kenya, the country's own format otherwise. The form receives the stored
 * form of the number under `name` (see `toStoredPhone`): "0717176167" for Kenya, country code
 * and number otherwise; empty when left blank.
 */
export function PhoneField({
  name,
  errors,
  placeholder,
}: {
  name: string;
  errors: Record<string, string>;
  placeholder?: string;
}) {
  const [country, setCountry] = useState<CountryCode>(DEFAULT_PHONE_COUNTRY);
  const [text, setText] = useState("");
  const message = errors[name];
  const Flag = flags[country];
  const option = (code: CountryCode) => (
    <option key={code} value={code}>
      {countryName(code)} (+{getCountryCallingCode(code)})
    </option>
  );
  return (
    <>
      <div
        className={cn(
          "mt-1.5 flex min-h-11 items-center rounded-[10px] border border-psp-line-strong bg-white focus-within:border-primary",
          message && "border-psp-danger focus-within:border-psp-danger"
        )}
      >
        {/* The native select sits invisibly over the flag, so it keeps keyboard and screen-reader use. */}
        <span className="relative flex items-center gap-1 self-stretch border-r border-psp-line-strong pl-3 pr-2">
          {Flag && (
            <span className="block w-5 overflow-hidden rounded-[2px] [&>svg]:block [&>svg]:h-auto [&>svg]:w-full">
              <Flag title={countryName(country)} />
            </span>
          )}
          <ChevronDown size={14} aria-hidden="true" className="text-psp-faint" />
          <select
            aria-label="Phone number country"
            value={country}
            onChange={(event) => {
              const next = event.target.value as CountryCode;
              setCountry(next);
              setText((current) => formatPhoneInput(current, next));
            }}
            className="absolute inset-0 cursor-pointer opacity-0"
          >
            {NEARBY.map(option)}
            <option disabled>──────────</option>
            {OTHERS.map(option)}
          </select>
        </span>
        <input
          id={fieldId(name)}
          type="tel"
          inputMode="tel"
          autoComplete="off"
          value={text}
          onChange={(event) => setText(formatPhoneInput(event.target.value, country))}
          placeholder={placeholder ?? (country === DEFAULT_PHONE_COUNTRY ? "0712 345 678" : "")}
          aria-invalid={message ? true : undefined}
          aria-describedby={message ? `${name}-error` : undefined}
          className="min-w-0 flex-1 bg-transparent px-3 py-2 text-[14.5px] tabular-nums text-psp-ink shadow-none outline-none placeholder:text-psp-faint"
        />
      </div>
      {/* A number that won't store goes as typed, so the action can say what's wrong with it. */}
      <input type="hidden" name={name} value={text ? (toStoredPhone(text, country) ?? text) : ""} />
    </>
  );
}
