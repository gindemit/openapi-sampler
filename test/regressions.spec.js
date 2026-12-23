import Ajv from 'ajv';
import Ajv2020 from 'ajv/dist/2020';
import { sample, inferType } from '../src/openapi-sampler';
import { regexSample } from '../src/samplers/string-regex';
import { toRFCDateTime, mergeDeep, uuid } from '../src/utils';

const ajv = new Ajv({ strict: false });

describe('schema constraint regressions', () => {
  test.each([
    { type: 'number', exclusiveMinimum: 0 },
    { type: 'number', exclusiveMaximum: 0 },
    { type: 'number', minimum: 0, maximum: 0 },
    { type: 'number', minimum: 0, exclusiveMaximum: 0.5 },
    { type: 'number', exclusiveMinimum: 0.2, exclusiveMaximum: 0.3 },
    { type: 'number', minimum: -0.2, exclusiveMinimum: 0, maximum: 0.1 },
    { type: 'number', minimum: -2, maximum: -1 },
    { type: 'integer', minimum: 1.2, maximum: 3.8 },
    { type: 'integer', maximum: -1.2 },
    { type: 'integer', exclusiveMinimum: -2, exclusiveMaximum: 0 },
    { type: ['integer', 'null'], minimum: 1.5 },
    { type: 'number', minimum: 1, multipleOf: 2 },
    { type: 'number', multipleOf: 0.25 },
    { type: 'number', minimum: -1, exclusiveMaximum: 0, multipleOf: 0.25 },
    { type: 'number', maximum: -0.2, multipleOf: 0.5 },
    { type: 'integer', minimum: 1, multipleOf: 0.75 },
    { type: 'number', exclusiveMinimum: 0.5, maximum: 0.75, multipleOf: 0.25 },
    { anyOf: [{ type: 'null' }] },
    { oneOf: [{ type: 'null' }, { type: 'integer' }] },
    { oneOf: [{ type: 'array', items: { const: 'item' } }, { type: 'boolean' }] },
    { type: 'string', maxLength: 0 },
    { type: 'string', minLength: 12, maxLength: 15 },
    { type: 'array', maxItems: 0, items: { type: 'string' } },
    { type: 'array', maxItems: 1, items: [{ type: 'string' }, { type: 'number' }] },
    { type: 'object', maxProperties: 0, additionalProperties: { type: 'string' } },
  ])('satisfies %j', schema => {
    const validate = ajv.compile(schema);
    const result = sample(schema);
    expect({ valid: validate(result), errors: validate.errors, result }).toEqual({ valid: true, errors: null, result });
  });

  test.each([
    [{ minimum: 0, exclusiveMinimum: true }, value => value > 0],
    [{ maximum: 0, exclusiveMaximum: true }, value => value < 0],
    [{ minimum: 0, maximum: 0.1, exclusiveMinimum: true }, value => value > 0 && value <= 0.1],
    [{ minimum: -0.2, maximum: 0, exclusiveMaximum: true }, value => value >= -0.2 && value < 0],
  ])('supports legacy exclusive bounds %j', (bounds, valid) => {
    expect(valid(sample({ type: 'number', ...bounds }))).toBe(true);
  });

  test.each(['const', 'default', 'example', 'examples', 'enum'])('preserves falsy %s values', keyword => {
    for (const value of ['', null, false, 0]) {
      const schema = { [keyword]: ['examples', 'enum'].includes(keyword) ? [value] : value };
      expect(sample(schema)).toBe(value);
    }
  });

  test('explicit values have documented precedence', () => {
    expect(sample({ example: 0, const: 1, examples: [2], enum: [3], default: 4 })).toBe(0);
    expect(sample({ const: false, examples: [2], enum: [3], default: 4 })).toBe(false);
    expect(sample({ examples: [''], enum: [3], default: 4 })).toBe('');
    expect(sample({ enum: [null], default: 4 })).toBe(null);
  });

  test.each([
    [{ properties: { id: { type: 'integer' } } }, { id: 0 }, 'object'],
    [{ items: { type: 'boolean' } }, [true], 'array'],
    [{ minLength: 8 }, 'stringst', 'string'],
    [{ minimum: 3 }, 3, 'number'],
    [{}, null, null],
    [{ type: [] }, null, null],
    [{ type: ['boolean', 'null'] }, true, 'boolean'],
  ])('infers %j', (schema, result, type) => {
    expect(sample(schema)).toEqual(result);
    expect(inferType(schema)).toBe(type);
  });

  test('prefix items respect maximum length', () => {
    expect(sample({ type: 'array', maxItems: 1, prefixItems: [{ const: 1 }, { const: 2 }] })).toEqual([1]);
  });

  test.each([
    [{ prefixItems: [{ const: 'head' }] }, ['head']],
    [{ prefixItems: [{ const: 'head' }], items: { const: 'tail' }, minItems: 2 }, ['head', 'tail']],
    [{ prefixItems: [{ const: 'head' }], items: false }, ['head']],
    [{ prefixItems: [{ const: 'head' }], minItems: 2 }, ['head', null]],
    [{ items: true, minItems: 2 }, [null, null]],
    [{ minItems: 2 }, [null, null]],
  ])('samples arrays with prefix or unconstrained items %j', (constraints, expected) => {
    const schema = { type: 'array', ...constraints };
    const result = sample(schema);
    expect(result).toEqual(expected);
    expect(new Ajv2020({ strict: false }).validate(schema, result)).toBe(true);
  });

  test.each([
    { type: 'integer', exclusiveMinimum: 0, exclusiveMaximum: 1 },
    { type: 'integer', minimum: 0.2, maximum: 0.8 },
    { type: 'number', minimum: 2, maximum: 1 },
    { type: 'number', minimum: 1, maximum: 1, exclusiveMaximum: true },
    { type: 'integer', minimum: 1, maximum: 1, multipleOf: 2 },
  ])('rejects unsatisfiable numeric bounds %j', schema => {
    expect(() => sample(schema)).toThrow('specified bounds');
  });

  test('maximum properties keeps required values before optional values', () => {
    const schema = { type: 'object', maxProperties: 2, required: ['last'], properties: { first: { const: 0 }, skipped: { const: 1 }, last: { const: false } } };
    const result = sample(schema);
    expect(result).toEqual({ last: false, first: 0 });
    expect(ajv.validate(schema, result)).toBe(true);
  });

  test.each(['idn-email', 'idn-hostname', 'iri', 'iri-reference', 'unknown'])('returns deterministic nonempty %s strings', format => {
    const result = sample({ type: 'string', format });
    expect(typeof result).toBe('string');
    expect(result.length).toBeGreaterThan(0);
    expect(sample({ type: 'string', format })).toBe(result);
  });

  test('required special property names are retained without changing the prototype', () => {
    const schema = JSON.parse('{"type":"object","required":["hasOwnProperty","__proto__"],"properties":{"hasOwnProperty":{"const":1},"__proto__":{"const":{"safe":true}},"other":{"const":2}}}');
    const result = sample(schema, { skipNonRequired: true });
    expect(Object.keys(result)).toEqual(['hasOwnProperty', '__proto__']);
    expect(Object.getPrototypeOf(result)).toBe(Object.prototype);
    expect(result.__proto__).toEqual({ safe: true });
  });

  test('additional property samples never overwrite declared property constraints', () => {
    const schema = {
      type: 'object', required: ['property1', 'property2'],
      properties: { property1: { type: 'integer', const: 7 }, property2: { type: 'boolean', const: false } },
      additionalProperties: { type: 'string' }
    };
    const result = sample(schema);
    expect(result).toEqual({ property1: 7, property2: false, property3: 'string', property4: 'string' });
    expect(ajv.validate(schema, result)).toBe(true);
  });

  test('custom additional-property names avoid declared fields and read-only omissions', () => {
    const schema = {
      type: 'object', properties: {
        extra1: { type: 'integer', const: 9 }, extra2: { type: 'string', readOnly: true }
      }, additionalProperties: { type: 'boolean', 'x-additionalPropertiesName': 'extra' }
    };
    expect(sample(schema, { skipReadOnly: true })).toEqual({ extra1: 9, extra3: true, extra4: true });
  });

  test.each(['constructor', 'toString', '__proto__'])('property trimming does not resurrect skipped %s', propertyName => {
    const properties = JSON.parse(`{"${propertyName}":{"type":"string","readOnly":true},"visible":{"const":"keep"},"extra":{"const":2}}`);
    const schema = { type: 'object', properties, required: [propertyName], maxProperties: 1 };
    const result = sample(schema, { skipReadOnly: true });
    expect(result).toEqual({ visible: 'keep' });
    expect(Object.prototype.hasOwnProperty.call(result, propertyName)).toBe(false);
    expect(Object.getPrototypeOf(result)).toBe(Object.prototype);
  });
});

describe('traversal contracts', () => {
  test('resolves escaped references repeatedly without mutating the document', () => {
    const spec = { definitions: { 'a/b': { type: 'object', properties: { value: { const: false } } } } };
    const schema = { type: 'object', properties: { first: { $ref: '#/definitions/a~1b' }, second: { $ref: '#/definitions/a~1b' } } };
    const before = JSON.stringify({ schema, spec });
    expect(sample(schema, {}, spec)).toEqual({ first: { value: false }, second: { value: false } });
    expect(JSON.stringify({ schema, spec })).toBe(before);
    expect(sample({ $ref: '#/definitions/a~1b' }, {}, spec)).toEqual({ value: false });
  });

  test('sampling recovers after a reference error', () => {
    expect(() => sample({ $ref: '#/missing' })).toThrow('full specification');
    expect(() => sample({ $ref: '#/missing' }, {}, {})).toThrow();
    expect(sample({ properties: { ok: { type: 'boolean' } } })).toEqual({ ok: true });
  });

  test('handles direct cycles and depth limits', () => {
    const schema = { type: 'object', properties: {} };
    schema.properties.self = schema;
    expect(sample(schema)).toEqual({ self: { self: {} } });
    expect(sample({ type: 'array', items: schema }, { maxSampleDepth: 1 })).toEqual([{}]);
  });

  test.each(['oneOf', 'anyOf', 'allOf'])('merges object %s and preserves explicit empty examples', keyword => {
    expect(sample({ properties: { base: { const: 0 } }, [keyword]: [{ properties: { child: { const: false } } }] })).toEqual({ base: 0, child: false });
    expect(sample({ default: '', [keyword]: [{ type: 'string' }] })).toBe('');
  });

  test('conditional schemas combine constraints and properties', () => {
    expect(sample({ type: 'object', if: { properties: { kind: { const: 'a' } } }, then: { properties: { value: { const: 1 } } } })).toEqual({ kind: 'a', value: 1 });
  });

  test('filters annotations inherited through composition', () => {
    const schema = { type: 'object', properties: { visible: { const: 1 }, read: { readOnly: true, oneOf: [{ type: 'string' }] }, write: { writeOnly: true, anyOf: [{ type: 'string' }] } } };
    expect(sample(schema, { skipReadOnly: true, skipWriteOnly: true })).toEqual({ visible: 1 });
  });
});

describe('supported regex generation', () => {
  test.each(['a{3}', 'a{2,4}', 'a?', 'a*', 'a+', '[a-z]{3}', '[0-9]{2,4}', '[a-z]?', '[a-z]*', '[a-z]+', '[^0-9]{2}', '[-a-z]{2}', '#{2,3}', '#{2}', /[a-z]{2}/i, /[A-Z]{2}/i, /[ab]{2}/i, '.{2}', ''])('matches %s', pattern => {
    const output = regexSample(pattern);
    const expression = pattern instanceof RegExp ? pattern : new RegExp(pattern);
    expect(expression.test(output)).toBe(true);
    expect(regexSample(pattern)).toBe(output);
  });

  test.each(['[z-a]', 'a{5,2}', '[a-z]{5,2}', '#{5,2}'])('rejects invalid ranges %s', pattern => {
    expect(() => regexSample(pattern)).toThrow(/order/);
  });

  test('patterns are opt-in and formats take precedence', () => {
    expect(sample({ type: 'string', pattern: '[a-z]{3}' })).toBe('string');
    expect(sample({ type: 'string', pattern: '[a-z]{3}' }, { enablePatterns: true })).toBe('aaa');
    expect(sample({ type: 'string', format: 'email', pattern: '[a-z]{3}' }, { enablePatterns: true })).toBe('user@example.com');
  });
});

describe('utility contracts', () => {
  test('formats UTC time and milliseconds independent of locale', () => {
    const date = new Date('2024-02-03T04:05:06.007Z');
    expect(toRFCDateTime(date, false, false, true)).toBe('2024-02-03T04:05:06.007Z');
    expect(toRFCDateTime(date, true, false, false)).toBe('2024-02-03');
    expect(toRFCDateTime(date, false, true, false)).toBe('T04:05:06Z');
  });
  test('deep merge preserves nested data and arrays without mutating inputs', () => {
    const first = { nested: { a: 1 }, list: [1] };
    expect(mergeDeep(first, { nested: { b: 2 }, list: [2, 3] })).toEqual({ nested: { a: 1, b: 2 }, list: [2, 3] });
    expect(first).toEqual({ nested: { a: 1 }, list: [1] });
  });
  test('UUIDs are deterministic and conform to v4 shape', () => {
    expect(uuid('')).toMatch(/^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/);
    expect(uuid('id')).toBe(uuid('id'));
    expect(uuid('id')).not.toBe(uuid('name'));
  });
});

describe('allOf keeps pinned (enum/const/example/default) property values', () => {
  const spec = {
    components: {
      schemas: {
        ErrorResponse: { type: 'object', properties: { message: { type: 'string' }, code: { type: 'string' } } },
        NotFoundError: { allOf: [{ $ref: '#/components/schemas/ErrorResponse' }] },
        Code: { type: 'string', enum: ['ref-code'] },
      },
    },
  };

  test('parent enum sibling of allOf wins over a generic $ref member (ApiDef 410 errors)', () => {
    const schema = {
      type: 'object',
      allOf: [{ $ref: '#/components/schemas/NotFoundError' }],
      properties: { code: { type: 'string', enum: ['not-found-organization'] } },
    };
    expect(sample(schema, {}, spec)).toEqual({ message: 'string', code: 'not-found-organization' });
  });

  test('parent property given as $ref to an enum schema wins', () => {
    const schema = {
      type: 'object',
      allOf: [{ $ref: '#/components/schemas/ErrorResponse' }],
      properties: { code: { $ref: '#/components/schemas/Code' } },
    };
    expect(sample(schema, {}, spec)).toEqual({ message: 'string', code: 'ref-code' });
  });

  test('parent example, const and default win over generic member properties', () => {
    const schema = {
      type: 'object',
      allOf: [{ type: 'object', properties: { a: { type: 'string' }, b: { type: 'string' }, c: { type: 'string' } } }],
      properties: { a: { type: 'string', example: 'ex' }, b: { const: 'k' }, c: { type: 'string', default: 'd' } },
    };
    expect(sample(schema)).toEqual({ a: 'ex', b: 'k', c: 'd' });
  });

  test('member enum still wins over a generic parent property', () => {
    const schema = {
      type: 'object',
      allOf: [{ type: 'object', properties: { code: { type: 'string', enum: ['nf'] } } }],
      properties: { code: { type: 'string' } },
    };
    expect(sample(schema)).toEqual({ code: 'nf' });
  });

  test('earlier-sibling enum wins over a later generic sibling', () => {
    const schema = {
      allOf: [
        { type: 'object', properties: { code: { type: 'string', enum: ['nf'] } } },
        { type: 'object', properties: { code: { type: 'string' } } },
      ],
    };
    expect(sample(schema)).toEqual({ code: 'nf' });
  });

  test('when several sources pin a property, the last one wins', () => {
    const schema = {
      allOf: [
        { type: 'object', properties: { code: { type: 'string', enum: ['first'] } } },
        { type: 'object', properties: { code: { type: 'string', enum: ['second'] } } },
      ],
    };
    expect(sample(schema)).toEqual({ code: 'second' });
  });
});
