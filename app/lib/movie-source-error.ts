// Only use fixed messages and HTTP status codes here, never upstream response text.
export class MovieSourceError extends Error {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = "MovieSourceError";
  }
}
