/** A refusal or a bad request in the accounts and roles code, with a message that is safe to show. */
export class AccessError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = "AccessError";
  }
}
