import { HubConnection } from "./hub-connection";

describe("HubConnection - connectionId", () => {
	it("returns undefined before connect", () => {
		const connection = new HubConnection({ key: "connection-id", endpointUri: "http://localhost/hub" });
		try {
			expect(connection.connectionId).toBeUndefined();
		} finally {
			connection.dispose();
		}
	});
});