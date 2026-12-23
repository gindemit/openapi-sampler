import JsonPointer from 'json-pointer';
import { traverse } from './traverse';
import { mergeDeep } from './utils';

function resolveRef(schema, spec) {
  const seen = new Set();
  let current = schema;
  while (current && typeof current === 'object' && current.$ref && spec && !seen.has(current.$ref)) {
    seen.add(current.$ref);
    let ref = decodeURIComponent(current.$ref);
    if (ref.startsWith('#')) ref = ref.substring(1);
    try {
      current = JsonPointer.get(spec, ref);
    } catch (e) {
      return undefined;
    }
  }
  return current;
}

// A property schema "pins" its sample when it declares a concrete value:
// example, const, examples, enum or default.
function pinsValue(schema) {
  return schema.example !== undefined
    || schema.const !== undefined
    || (Array.isArray(schema.examples) && schema.examples.length > 0)
    || (Array.isArray(schema.enum) && schema.enum.length > 0)
    || schema.default !== undefined;
}

// Names of properties that `schema` pins, looking through $ref and nested allOf.
function pinnedProperties(schema, spec, names = new Set(), seen = new Set()) {
  const resolved = resolveRef(schema, spec);
  if (!resolved || typeof resolved !== 'object' || seen.has(resolved)) return names;
  seen.add(resolved);
  for (const member of resolved.allOf || []) {
    pinnedProperties(member, spec, names, seen);
  }
  const properties = resolved.properties || {};
  for (const name of Object.keys(properties)) {
    const property = resolveRef(properties[name], spec);
    if (property && typeof property === 'object' && pinsValue(property)) names.add(name);
  }
  return names;
}

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

export function allOfSample(into, children, options, spec, context) {
  let res = traverse(into, options, spec);
  const subSamples = [];
  // parent first, then allOf members in declaration order
  const sources = [{ schema: into, value: res.value }];

  for (let subSchema of children) {
    const { type, readOnly, writeOnly, value } = traverse({ type: res.type, ...subSchema }, options, spec, context);
    if (res.type && type && type !== res.type) {
      console.warn('allOf: schemas with different types can\'t be merged');
      res.type = type;
    }
    res.type = res.type || type;
    res.readOnly = res.readOnly || readOnly;
    res.writeOnly = res.writeOnly || writeOnly;
    // Include empty strings as valid values for merging
    if (value != null || value === '') subSamples.push(value);
    sources.push({ schema: subSchema, value });
  }

  if (res.type === 'object') {
    res.value = mergeDeep(res.value || {}, ...subSamples.filter(sample => typeof sample === 'object'));
    restorePinnedProperties(res.value, sources, spec);
    return res;
  } else {
    if (res.type === 'array') {
      // TODO: implement arrays
      if (!options.quiet) console.warn('OpenAPI Sampler: found allOf with "array" type. Result may be incorrect');
    }
    const lastSample = subSamples[subSamples.length - 1];
    res.value = lastSample != null ? lastSample : res.value;
    return res;
  }
}

// The plain merge lets a later generic sample (e.g. "string") overwrite a property value that an
// earlier source pinned with enum/const/example/default, which yields a sample that violates the
// pinned constraint. For each pinned property, keep the value of the last source that pins it.
function restorePinnedProperties(merged, sources, spec) {
  if (!isPlainObject(merged)) return;
  const pinned = sources.map(({ schema, value }) => (isPlainObject(value) ? pinnedProperties(schema, spec) : new Set()));
  const names = new Set();
  pinned.forEach(set => set.forEach(name => names.add(name)));

  names.forEach(name => {
    for (let i = sources.length - 1; i >= 0; i--) {
      const { value } = sources[i];
      if (pinned[i].has(name) && Object.prototype.hasOwnProperty.call(value, name)) {
        merged[name] = value[name];
        return;
      }
    }
  });
}
