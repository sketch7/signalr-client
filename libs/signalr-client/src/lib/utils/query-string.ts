export function buildQueryString(data: Record<string, string> | undefined): string {
	let queryString = "";
	if (!data) {
		return queryString;
	}
	// oxlint-disable-next-line guard-for-in
	for (const key in data) {
		queryString += queryString === "" ? "?" : "&";
		queryString += `${key}=${data[key]}`;
	}
	return queryString;
}