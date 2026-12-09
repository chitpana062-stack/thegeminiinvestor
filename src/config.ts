export const FINNHUB_API_KEY = "dc99hvhr01qvnvjl5o30dc99hvhr01qvnvjl5o3g";
export const TWELVE_DATA_API_KEY = "b76be0d0dfbd487a8d75ef9b4fa2bfc2";

export function isValidConfiguredKey(key: string): boolean {
  const trimmed = key.trim();
  return Boolean(
    trimmed &&
      trimmed !== "ใส่คีย์ Finnhub ตรงนี้" &&
      trimmed !== "ใส่คีย์ Twelve Data ตรงนี้"
  );
}
