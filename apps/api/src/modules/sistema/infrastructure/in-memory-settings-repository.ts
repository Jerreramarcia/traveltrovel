import type { SettingsRepository } from "../application/settings-repository.js";

export class InMemorySettingsRepository implements SettingsRepository {
  private failure: Error | null = null;

  constructor(private minAppVersion: string | null = null) {}

  failWith(error: Error): void {
    this.failure = error;
  }

  setMinAppVersion(value: string | null): void {
    this.minAppVersion = value;
  }

  getMinAppVersion(): Promise<string | null> {
    return this.failure ? Promise.reject(this.failure) : Promise.resolve(this.minAppVersion);
  }
}
