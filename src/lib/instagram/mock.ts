import { InstagramError } from "@/lib/instagram/errors";
import { REQUIRED_PERMISSIONS, type InstagramClient } from "@/lib/instagram/types";

const subscriptions = new Map<string, string[]>();

/** Used locally, so development never touches the real account. The token "invalid" is refused. */
export class MockInstagramClient implements InstagramClient {
  constructor(private readonly token: string) {}

  async listAccounts() {
    this.checkToken();
    return [{ id: "17840000000000001", username: "mock.bakery" }];
  }

  async listGrantedPermissions() {
    this.checkToken();
    return [...REQUIRED_PERMISSIONS];
  }

  async listSubscribedFields(accountId: string) {
    this.checkToken();
    return subscriptions.get(accountId) ?? [];
  }

  async subscribe(accountId: string, fields: readonly string[]) {
    this.checkToken();
    subscriptions.set(accountId, [...fields]);
  }

  private checkToken() {
    if (this.token === "invalid") throw new InstagramError("invalid_token", "Invalid access token", 190);
  }
}
