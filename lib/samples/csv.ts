// Writing CSV the way an export from another system would: quote only what needs it, CRLF line ends, UTF-8.

const field = (value: string | number | null | undefined): string => {
  const text = value === null || value === undefined ? "" : String(value);
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
};

export function toCsv(headers: readonly string[], rows: readonly (readonly (string | number | null | undefined)[])[]): string {
  return [headers, ...rows].map((cells) => cells.map(field).join(",")).join("\r\n") + "\r\n";
}
