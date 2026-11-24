import { traverse } from '../traverse';
export function sampleArray(schema, options = {}, spec, context) {
  const depth = (context && context.depth || 1);

  const legacyTuple = Array.isArray(schema.items);
  const prefix = schema.prefixItems || (legacyTuple ? schema.items : []);
  const tail = legacyTuple ? schema.additionalItems : schema.items ?? schema.contains;
  const maxItems = Math.min(schema.maxItems ?? Infinity, tail === false ? prefix.length : Infinity);
  const arrayLength = Math.min(maxItems, Math.max(
    schema.minItems ?? 0,
    prefix.length,
    tail === undefined || tail === false ? 0 : 1,
  ));

  const res = [];
  for (let i = 0; i < arrayLength; i++) {
    const itemSchema = i < prefix.length ? prefix[i] : tail;
    const { value: sample } = traverse(itemSchema || {}, options, spec, {depth: depth + 1});
    res.push(sample);
  }
  return res;
}
