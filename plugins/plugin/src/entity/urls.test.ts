import { resolveCheckstackUrl } from './urls';

describe('resolveCheckstackUrl', () => {
  it('joins a path to the Checkstack base URL', () => {
    expect(
      resolveCheckstackUrl({ baseUrl: 'https://cs.example.com/', url: '/systems/a' }),
    ).toBe('https://cs.example.com/systems/a');
    expect(
      resolveCheckstackUrl({ baseUrl: 'https://cs.example.com', url: 'systems/a' }),
    ).toBe('https://cs.example.com/systems/a');
  });

  it('keeps an absolute URL', () => {
    expect(
      resolveCheckstackUrl({ baseUrl: 'https://cs.example.com', url: 'https://other.test/x' }),
    ).toBe('https://other.test/x');
  });
});
