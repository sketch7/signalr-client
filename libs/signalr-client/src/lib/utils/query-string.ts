/** Appends encoded query-string data to a URI, after any query string it already has. */
export function appendQueryString(uri: string, data: Record<string, string> | undefined): string {
	const query = new URLSearchParams(data).toString();
	if (!query) {
		return uri;
	}
	return `${uri}${uri.includes("?") ? "&" : "?"}${query}`;
}