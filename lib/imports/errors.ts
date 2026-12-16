/** A problem the user can understand and act on, with the HTTP status it should be reported as. */
export class ImportError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = "ImportError";
  }
}
