import { describe, expect, test } from 'vitest';
import {
  validateUuid,
  validateImageName,
  parseApplicationIDs,
  findActiveVersion,
  prepareNewVersionConfig
} from '../src/utils.js';
import type { ApplicationVersionSummary, ReadApplicationVersionConfig } from '../src/types.js';

describe('Input Validation', () => {
  describe('validateUuid', () => {
    test('accepts valid UUIDs', () => {
      expect(() => validateUuid('123e4567-e89b-12d3-a456-426614174000', 'test')).not.toThrow();
      expect(() => validateUuid('550e8400-e29b-41d4-a716-446655440000', 'test')).not.toThrow();
    });

    test('rejects invalid UUIDs', () => {
      expect(() => validateUuid('invalid-uuid', 'test')).toThrow('test must be a valid UUID format');
      expect(() => validateUuid('123', 'test')).toThrow('test must be a valid UUID format');
      expect(() => validateUuid('', 'test')).toThrow('test must be a valid UUID format');
    });
  });

  describe('parseApplicationIDs', () => {
    test('parses single UUID', () => {
      const result = parseApplicationIDs('123e4567-e89b-12d3-a456-426614174000');
      expect(result).toEqual(['123e4567-e89b-12d3-a456-426614174000']);
    });

    test('parses multiple UUIDs separated by comma', () => {
      const result = parseApplicationIDs('123e4567-e89b-12d3-a456-426614174000,550e8400-e29b-41d4-a716-446655440000');
      expect(result).toEqual([
        '123e4567-e89b-12d3-a456-426614174000',
        '550e8400-e29b-41d4-a716-446655440000'
      ]);
    });

    test('trims whitespace around UUIDs', () => {
      const result = parseApplicationIDs(' 123e4567-e89b-12d3-a456-426614174000 , 550e8400-e29b-41d4-a716-446655440000 ');
      expect(result).toEqual([
        '123e4567-e89b-12d3-a456-426614174000',
        '550e8400-e29b-41d4-a716-446655440000'
      ]);
    });

    test('ignores empty entries', () => {
      const result = parseApplicationIDs('123e4567-e89b-12d3-a456-426614174000,,550e8400-e29b-41d4-a716-446655440000');
      expect(result).toEqual([
        '123e4567-e89b-12d3-a456-426614174000',
        '550e8400-e29b-41d4-a716-446655440000'
      ]);
    });

    test('throws error for empty input', () => {
      expect(() => parseApplicationIDs('')).toThrow('applicationID must contain at least one valid UUID');
      expect(() => parseApplicationIDs('   ')).toThrow('applicationID must contain at least one valid UUID');
      expect(() => parseApplicationIDs(',,')).toThrow('applicationID must contain at least one valid UUID');
    });

    test('throws error for invalid UUID in list', () => {
      expect(() => parseApplicationIDs('123e4567-e89b-12d3-a456-426614174000,invalid-uuid')).toThrow('applicationID must be a valid UUID format');
    });
  });

  describe('validateImageName', () => {
    test('accepts valid image names', () => {
      expect(() => validateImageName('nginx:latest')).not.toThrow();
      expect(() => validateImageName('registry.example.com/app:v1.0')).not.toThrow();
      expect(() => validateImageName('myapp')).not.toThrow();
      expect(() => validateImageName('ghcr.io/user/repo:tag')).not.toThrow();
    });

    test('rejects invalid image names', () => {
      expect(() => validateImageName('')).toThrow('Image name cannot be empty');
      expect(() => validateImageName('   ')).toThrow('Image name cannot be empty');
      expect(() => validateImageName('a'.repeat(513))).toThrow('Image name cannot exceed 512 characters');
    });
  });
});

describe('Version Management', () => {
  describe('findActiveVersion', () => {
    test('finds version with active nodes', () => {
      const versions: ApplicationVersionSummary[] = [
        { version: 1, image: 'nginx:1', activeNodeCount: 0, created: 100 },
        { version: 2, image: 'nginx:2', activeNodeCount: 3, created: 200 },
        { version: 3, image: 'nginx:3', activeNodeCount: 0, created: 300 }
      ];
      expect(findActiveVersion(versions)).toBe(2);
    });

    test('returns latest version when no active nodes', () => {
      const versions: ApplicationVersionSummary[] = [
        { version: 1, image: 'nginx:1', activeNodeCount: 0, created: 100 },
        { version: 2, image: 'nginx:2', activeNodeCount: 0, created: 200 },
        { version: 3, image: 'nginx:3', activeNodeCount: 0, created: 300 }
      ];
      expect(findActiveVersion(versions)).toBe(3);
    });

    test('returns null for empty array', () => {
      expect(findActiveVersion([])).toBeNull();
    });

    test('finds highest active version when multiple are active', () => {
      const versions: ApplicationVersionSummary[] = [
        { version: 1, image: 'nginx:1', activeNodeCount: 2, created: 100 },
        { version: 2, image: 'nginx:2', activeNodeCount: 0, created: 200 },
        { version: 3, image: 'nginx:3', activeNodeCount: 5, created: 300 }
      ];
      expect(findActiveVersion(versions)).toBe(3);
    });
  });

  describe('prepareNewVersionConfig', () => {
    test('copies all required fields and updates image', () => {
      const existing: ReadApplicationVersionConfig = {
        cpu: 500,
        memory: 1024,
        scalingMode: 'cpu',
        minScale: 1,
        maxScale: 3,
        image: 'old:latest',
        registryUsername: null,
        registryPassword: null,
        exposedPorts: [],
        env: [{ key: 'FOO', value: 'bar', secret: false }],
        activeNodeCount: 1,
        created: 123456
      };

      const result = prepareNewVersionConfig(existing, 'new:latest');

      expect(result.image).toBe('new:latest');
      expect(result.cpu).toBe(500);
      expect(result.memory).toBe(1024);
      expect(result.scalingMode).toBe('cpu');
      expect(result.minScale).toBe(1);
      expect(result.maxScale).toBe(3);
      expect(result.registryPasswordAction).toBe('keep');
      expect(result.env).toHaveLength(1);
      expect(result.env[0].secret).toBe(false);
      expect(result.env[0].value).toBe('bar');
    });

    test('preserves optional fields', () => {
      const existing: ReadApplicationVersionConfig = {
        cpu: 1000,
        memory: 2048,
        scalingMode: 'fixed',
        fixedScale: 2,
        scaleInThreshold: 30,
        scaleOutThreshold: 70,
        image: 'old:v1',
        cmd: ['npm', 'start'],
        registryUsername: 'user',
        registryPassword: null,
        exposedPorts: [
          {
            targetPort: 8080,
            loadBalancerPort: 80
          }
        ],
        env: [],
        activeNodeCount: 2,
        created: 123456
      };

      const result = prepareNewVersionConfig(existing, 'new:v2');

      expect(result.fixedScale).toBe(2);
      expect(result.scaleInThreshold).toBe(30);
      expect(result.scaleOutThreshold).toBe(70);
      expect(result.cmd).toEqual(['npm', 'start']);
      expect(result.exposedPorts).toHaveLength(1);
      expect(result.exposedPorts[0].targetPort).toBe(8080);
    });

    test('handles secret environment variables correctly', () => {
      const existing: ReadApplicationVersionConfig = {
        cpu: 500,
        memory: 1024,
        scalingMode: 'cpu',
        image: 'old:latest',
        registryUsername: null,
        registryPassword: null,
        exposedPorts: [],
        env: [
          { key: 'API_KEY', value: null, secret: true },
          { key: 'DEBUG', value: 'true', secret: false }
        ],
        activeNodeCount: 1,
        created: 123456
      };

      const result = prepareNewVersionConfig(existing, 'new:latest');

      expect(result.env).toHaveLength(2);

      // Secret env var should not have value field
      expect(result.env[0].key).toBe('API_KEY');
      expect(result.env[0].secret).toBe(true);
      expect(result.env[0].value).toBeUndefined();

      // Non-secret env var should have value field
      expect(result.env[1].key).toBe('DEBUG');
      expect(result.env[1].secret).toBe(false);
      expect(result.env[1].value).toBe('true');
    });
  });
});
