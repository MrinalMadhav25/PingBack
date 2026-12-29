import { InstagramError } from "@/lib/instagram/errors";
import {
  REQUIRED_PERMISSIONS,
  type ContainerStatus,
  type InstagramChat,
  type InstagramClient,
  type InstagramComment,
  type InstagramMediaItem,
  type InstagramMessage,
  type NewContainer,
} from "@/lib/instagram/types";

/** `to` is a comment ID, or the customer's ID for a chat message. */
type SentReply = { target: "public" | "dm" | "chat"; to: string; text: string };

/** What the pretend Instagram holds. Tests read and change it. */
type MockState = {
  subscriptions: Map<string, string[]>;
  media: InstagramMediaItem[];
  comments: Map<string, InstagramComment[]>;
  replies: Map<string, InstagramComment[]>;
  messages: Map<string, InstagramMessage[]>;
  chats: InstagramChat[];
  sent: SentReply[];
  /** Called before each reply. Throw an InstagramError here to test a failure. */
  beforeReply: ((reply: SentReply) => void) | null;
  containers: Map<string, MockContainer>;
  published: { accountId: string; containerId: string; container: NewContainer }[];
  quota: { used: number; total: number };
  /** Called around each publish call. Throw in `after` to lose the answer of a call that worked. */
  onPublish: ((step: "before" | "after", container: NewContainer) => void) | null;
};
type MockContainer = { container: NewContainer; status: ContainerStatus; detail: string };

const DAY_MS = 86_400_000;
const sampleMedia = (id: string, mediaType: string, caption: string, daysAgo: number): InstagramMediaItem => ({
  id,
  mediaType,
  caption,
  permalink: null,
  thumbnailUrl: null,
  postedAt: new Date(Date.now() - daysAgo * DAY_MS),
  commentsCount: 0,
});

const globalForMock = globalThis as unknown as { mockInstagram?: MockState };

/** Kept on globalThis, so every route and hot reload sees the same state. */
export const mockInstagram: MockState = (globalForMock.mockInstagram ??= {
  subscriptions: new Map(),
  media: [
    sampleMedia("18000000000000001", "IMAGE", "Chocolate truffle cake (sample post)", 1),
    sampleMedia("18000000000000002", "REEL", "A morning in our bakery (sample Reel)", 2),
  ],
  comments: new Map(),
  replies: new Map(),
  messages: new Map(),
  chats: [],
  sent: [],
  beforeReply: null,
  containers: new Map(),
  published: [],
  quota: { used: 0, total: 50 },
  onPublish: null,
});

let counter = 0;
const nextId = () => `${Date.now()}${String(counter++).padStart(4, "0")}`;

/** Used locally, so development never touches the real account. The tokens "invalid" and "blocked" are refused. */
export class MockInstagramClient implements InstagramClient {
  readonly usage = { percent: 0 };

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
    return mockInstagram.subscriptions.get(accountId) ?? [];
  }

  async subscribe(accountId: string, fields: readonly string[]) {
    this.checkToken();
    mockInstagram.subscriptions.set(accountId, [...fields]);
  }

  async listMedia(_accountId: string, limit: number) {
    this.checkToken();
    return mockInstagram.media.slice(0, limit);
  }

  async getMedia(mediaId: string) {
    this.checkToken();
    const media = mockInstagram.media.find((item) => item.id === mediaId);
    if (!media) throw new InstagramError("rejected", "This post does not exist.", 100);
    return media;
  }

  async listComments(mediaId: string) {
    this.checkToken();
    return { comments: mockInstagram.comments.get(mediaId) ?? [], next: null };
  }

  async listReplies(commentId: string) {
    this.checkToken();
    return mockInstagram.replies.get(commentId) ?? [];
  }

  async replyToComment(commentId: string, text: string) {
    this.send({ target: "public", to: commentId, text });
    return nextId();
  }

  async sendPrivateReply(_accountId: string, commentId: string, text: string) {
    this.send({ target: "dm", to: commentId, text });
    return { recipientId: `16${commentId}`, messageId: nextId() };
  }

  async listRecentMessages(_accountId: string, userId: string) {
    this.checkToken();
    return mockInstagram.messages.get(userId) ?? null;
  }

  async listChats() {
    this.checkToken();
    return mockInstagram.chats;
  }

  async sendMessage(_accountId: string, userId: string, text: string) {
    this.send({ target: "chat", to: userId, text });
    return nextId();
  }

  async getProfile() {
    this.checkToken();
    return { username: "mock.customer", name: "Mock Customer" };
  }

  async createContainer(_accountId: string, container: NewContainer) {
    this.checkToken();
    const id = nextId();
    mockInstagram.containers.set(id, { container, status: "FINISHED", detail: "" });
    return id;
  }

  async getContainer(containerId: string) {
    this.checkToken();
    const { status, detail } = mockInstagram.containers.get(containerId) ?? { status: "EXPIRED" as const, detail: "" };
    return { status, detail };
  }

  async publishContainer(accountId: string, containerId: string) {
    this.checkToken();
    const entry = mockInstagram.containers.get(containerId);
    if (!entry) throw new InstagramError("rejected", "Unknown container.", 100);
    const { container } = entry;
    mockInstagram.onPublish?.("before", container);
    entry.status = "PUBLISHED";
    mockInstagram.published.push({ accountId, containerId, container });
    const id = nextId();
    const caption = "caption" in container ? container.caption : "";
    const permalink = `https://www.instagram.com/p/mock${id}/`;
    mockInstagram.media.unshift({ ...sampleMedia(id, container.type, caption, 0), permalink });
    mockInstagram.onPublish?.("after", container);
    return id;
  }

  async getPublishingQuota() {
    this.checkToken();
    return mockInstagram.quota;
  }

  async commentOnMedia(mediaId: string, text: string) {
    this.send({ target: "public", to: mediaId, text });
    return nextId();
  }

  private send(reply: SentReply) {
    this.checkToken();
    mockInstagram.beforeReply?.(reply);
    mockInstagram.sent.push(reply);
  }

  private checkToken() {
    if (this.token === "blocked") throw new InstagramError("blocked", "API access blocked.", 200, 5258005);
    if (this.token === "invalid") throw new InstagramError("invalid_token", "Invalid access token", 190);
  }
}
