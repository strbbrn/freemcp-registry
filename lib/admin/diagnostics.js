// Exception text can contain SQL, credentials or request data. Only these
// fixed classifications may leave the request.
function classify(error) {
  const message = error instanceof Error ? error.message : '';
  if (/expression tree is too large/i.test(message)) return 'd1-expression-depth';
  if (/SQLITE_CONSTRAINT|D1_ERROR.*constraint/i.test(message)) return 'd1-constraint';
  if (/D1_(?:ERROR|TYPE_ERROR)|SQLITE_[A-Z_]+/.test(message)) return 'd1-error';
  if (error instanceof SyntaxError) return 'syntax-error';
  if (error instanceof TypeError) return 'type-error';
  if (error instanceof RangeError) return 'range-error';
  return 'unexpected-error';
}

export function failureReference(error, diagnostics) {
  const reference = crypto.randomUUID();
  console.error(JSON.stringify({
    event: 'admin.unexpected_error',
    reference,
    operation: diagnostics.operation,
    stage: diagnostics.stage,
    classification: classify(error),
  }));
  return reference;
}
