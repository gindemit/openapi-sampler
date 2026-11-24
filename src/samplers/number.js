function sampleMultiple(step, integer, minimum, maximum, exclusiveMinimum, exclusiveMaximum) {
  const [mantissa, exponent = 0] = step.toString().split('e');
  const decimals = (mantissa.split('.')[1] || '').length;
  let scale = decimals - Number(exponent);
  let coefficient = Number(mantissa.replace('.', ''));

  // Reduce the decimal fraction. Its numerator is the smallest integer multiple.
  if (integer && scale > 0) {
    for (const factor of [2, 5]) {
      for (let i = 0; i < scale && coefficient % factor === 0; i++) {
        coefficient /= factor;
      }
    }
    scale = 0;
  }

  const increment = Number(`${coefficient}e${-scale}`);
  const valueAt = index => {
    const unscaled = index * coefficient;
    // A product within the safe-integer range can be converted without decimal drift.
    return Number.isSafeInteger(unscaled) ? Number(`${unscaled}e${-scale}`) : index * increment;
  };
  if (Number.isFinite(minimum)) {
    const index = Math.floor(minimum / increment);
    const value = valueAt(index);
    return value < minimum || (exclusiveMinimum && value <= minimum) ? valueAt(index + 1) : value;
  }
  if (Number.isFinite(maximum)) {
    const index = Math.ceil(maximum / increment);
    const value = valueAt(index);
    return value > maximum || (exclusiveMaximum && value >= maximum) ? valueAt(index - 1) : value;
  }
  return 0;
}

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
  if (Number.isFinite(schema.multipleOf) && schema.multipleOf > 0) {
    result = sampleMultiple(schema.multipleOf, integer, minimum, maximum, exclusiveMinimum, exclusiveMaximum);
  } else if (Number.isFinite(minimum)) {
    result = exclusiveMinimum ? Math.floor(minimum) + 1 : integer ? Math.ceil(minimum) : minimum;
  } else if (Number.isFinite(maximum)) {
    result = exclusiveMaximum ? Math.ceil(maximum) - 1 : integer ? Math.floor(maximum) : maximum;
  }

  if (!(schema.multipleOf > 0) && (result > maximum || (exclusiveMaximum && result >= maximum))) {
    result = integer
      ? exclusiveMaximum ? Math.ceil(maximum) - 1 : Math.floor(maximum)
      : minimum / 2 + maximum / 2;
  }

  if (!Number.isFinite(result) || result < minimum || result > maximum ||
    (exclusiveMinimum && result <= minimum) || (exclusiveMaximum && result >= maximum)) {
    throw new Error('Cannot sample a number within the specified bounds.');
  }
  return result;
}
