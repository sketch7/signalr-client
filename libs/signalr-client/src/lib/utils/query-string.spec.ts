import { appendQueryString } from "./query-string";

describe("appendQueryString", () => {
	it.each<{ name: string; uri: string; data: Record<string, string> | undefined; expected: string }>([
		{ name: "no data", uri: "/hero", data: undefined, expected: "/hero" },
		{ name: "empty data", uri: "/hero", data: {}, expected: "/hero" },
		{ name: "one value", uri: "/hero", data: { token: "user-id" }, expected: "/hero?token=user-id" },
		{ name: "several values", uri: "/hero", data: { token: "user-id", role: "mid" }, expected: "/hero?token=user-id&role=mid" },
		{
			name: "reserved characters",
			uri: "/hero",
			data: { token: "a+b/c=d&e", name: "Miss Fortune" },
			expected: "/hero?token=a%2Bb%2Fc%3Dd%26e&name=Miss+Fortune",
		},
		{ name: "an existing query string", uri: "/hero?region=euw", data: { token: "user-id" }, expected: "/hero?region=euw&token=user-id" },
		{ name: "an existing query string and no data", uri: "/hero?region=euw", data: {}, expected: "/hero?region=euw" },
	])("should build the url with $name", ({ uri, data, expected }) => {
		expect(appendQueryString(uri, data)).toBe(expected);
	});
});