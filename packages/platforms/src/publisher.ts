export interface PostDetails {
  title: string;
  description: string;
  privacy: "private" | "unlisted" | "public";
  /** Size of the video. */
  bytes: number;
}

export interface Published {
  id: string;
  url: string;
}

/**
 * One account on one platform, ready to upload to. An upload takes two steps, so that its reference can be saved
 * before the video leaves: whatever goes wrong after that, `check` can tell whether the video was published.
 */
export interface Publisher {
  /** Announces an upload and returns its reference. Nothing is published yet. */
  start(post: PostDetails): Promise<string>;
  /** Sends the video, which publishes it. */
  send(ref: string, video: Uint8Array<ArrayBuffer>): Promise<Published>;
  /**
   * What became of an upload: the published video, "unfinished" when it never fully arrived and never will by itself,
   * "processing" when it did and an answer will come, or "unknown" when the platform forgot about it.
   */
  check(ref: string, bytes: number): Promise<Published | "unfinished" | "processing" | "unknown">;
}
