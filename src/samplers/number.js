export function sampleNumber(schema) {
  let minimum = schema.minimum === undefined ? -Infinity : schema.minimum;
  let maximum = schema.maximum === undefined ? Infinity : schema.maximum;
  let exclusiveMinimum = schema.exclusiveMinimum === true;
  let exclusiveMaximum = schema.exclusiveMaximum === true;

  // OpenAPI 3.0 uses boolean exclusivity; JSON Schema uses numeric bounds.
  if (typeof schema.exclusiveMinimum === 'number' && schema.exclusiveMinimum >= minimum) {
    minimum = schema.exclusiveMinimum;
    exclusiveMinimum = true;
  }
  if (typeof schema.exclusiveMaximum === 'number' && schema.exclusiveMaximum <= maximum) {
    maximum = schema.exclusiveMaximum;
    exclusiveMaximum = true;
  }

  const integer = schema.type === 'integer';
  let result = schema.type === 'number' && ['float', 'double'].includes(schema.format) ? 0.1 : 0;
  if (Number.isFinite(minimum)) {
    result = exclusiveMinimum ? Math.floor(minimum) + 1 : integer ? Math.ceil(minimum) : minimum;
  } else if (Number.isFinite(maximum)) {
    result = exclusiveMaximum ? Math.ceil(maximum) - 1 : integer ? Math.floor(maximum) : maximum;
  }

  if (result > maximum || (exclusiveMaximum && result >= maximum)) {
    result = integer
      ? exclusiveMaximum ? Math.ceil(maximum) - 1 : Math.floor(maximum)
      : minimum / 2 + maximum / 2;
  }

  if (result < minimum || result > maximum ||
    (exclusiveMinimum && result <= minimum) || (exclusiveMaximum && result >= maximum)) {
    throw new Error('Cannot sample a number within the specified bounds.');
  }
  return result;
}
