export class InterpretationUnavailableError extends Error {
  constructor(message = 'Interpretation is unavailable. You can still search with manual filters.') {
    super(message);
    this.name = 'InterpretationUnavailableError';
    this.code = 'INTERPRETATION_UNAVAILABLE';
  }
}
