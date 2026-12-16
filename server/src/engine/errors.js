export class EngineError extends Error {
  constructor(code, message, httpStatus = 400) {
    super(message);
    this.name = 'EngineError';
    this.code = code;
    this.httpStatus = httpStatus;
  }
}
