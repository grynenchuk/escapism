/** A short name for a browser, from its user agent. */
export function describeDevice(agent: string): string {
  if (!agent) return 'Невідомий пристрій';
  const browser = /Firefox/.exec(agent)
    ? 'Firefox'
    : /Edg\//.exec(agent)
      ? 'Edge'
      : /Chrome/.exec(agent)
        ? 'Chrome'
        : /Safari/.exec(agent)
          ? 'Safari'
          : 'Браузер';
  const system = /Android/.exec(agent)
    ? 'Android'
    : /iPhone|iPad/.exec(agent)
      ? 'iOS'
      : /Windows/.exec(agent)
        ? 'Windows'
        : /Mac OS/.exec(agent)
          ? 'macOS'
          : /Linux/.exec(agent)
            ? 'Linux'
            : '';
  return system ? `${browser}, ${system}` : browser;
}
