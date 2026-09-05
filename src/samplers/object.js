import { traverse } from '../traverse';

function defineSampleProperty(target, name, value) {
  Object.defineProperty(target, name, { value, enumerable: true, configurable: true, writable: true });
}

export function sampleObject(schema, options = {}, spec, context) {
  let res = {};
  const depth = (context && context.depth || 1);

  if (schema && typeof schema.properties === 'object') {

    // Prepare for skipNonRequired option
    const requiredProperties = Array.isArray(schema.required) ? schema.required : [];
    const requiredPropertiesMap = Object.create(null);

    for (const requiredProperty of requiredProperties) {
        requiredPropertiesMap[requiredProperty] = true;
    }

    Object.keys(schema.properties).forEach(propertyName => {
      // skip before traverse that could be costly
      if (options.skipNonRequired && !Object.prototype.hasOwnProperty.call(requiredPropertiesMap, propertyName)) {
        return;
      }

      const sample = traverse(schema.properties[propertyName], options, spec, { propertyName, depth: depth + 1 });
      if (options.skipReadOnly && sample.readOnly) {
        return;
      }

      if (options.skipWriteOnly && sample.writeOnly) {
        return;
      }
      defineSampleProperty(res, propertyName, sample.value);
    });
  }

  if (schema && typeof schema.additionalProperties === 'object') {
    const propertyName = schema.additionalProperties['x-additionalPropertiesName'] || 'property';
    let nextIndex = 1;
    for (let added = 0; added < 2; added++) {
      let candidate;
      do {
        candidate = `${String(propertyName)}${nextIndex++}`;
      } while (schema.properties && Object.prototype.hasOwnProperty.call(schema.properties, candidate));
      defineSampleProperty(res, candidate, traverse(schema.additionalProperties, options, spec, {depth: depth + 1 }).value);
    }
  }

  // Strictly enforce maxProperties constraint
  if (schema && schema.maxProperties !== undefined && Object.keys(res).length > schema.maxProperties) {
    const filteredResult = {};
    let propertiesAdded = 0;

    // Always include required properties first, if present
    const requiredProperties = Array.isArray(schema.required) ? schema.required : [];
    requiredProperties.forEach(propName => {
        if (Object.prototype.hasOwnProperty.call(res, propName) && res[propName] !== undefined) {
            defineSampleProperty(filteredResult, propName, res[propName]);
            propertiesAdded++;
        }
    });

    // Add other properties until maxProperties is reached
    Object.keys(res).forEach(propName => {
        if (propertiesAdded < schema.maxProperties && !Object.prototype.hasOwnProperty.call(filteredResult, propName)) {
            defineSampleProperty(filteredResult, propName, res[propName]);
            propertiesAdded++;
        }
    });

    res = filteredResult;
  }

  return res;
}
