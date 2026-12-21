export class EngineSessionError extends Error {
  constructor(readonly code: string, message: string) {
    super(message);
    this.name = 'EngineSessionError';
  }
}
