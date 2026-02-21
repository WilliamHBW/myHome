/**
 * Home Assistant REST API client.
 * Supports entity state queries, service discovery, and automation CRUD.
 */

export interface HaConfig {
  baseUrl: string;
  token: string;
}

export interface EntityState {
  entity_id: string;
  state: string;
  attributes: Record<string, unknown>;
  last_changed: string;
  last_updated: string;
}

export interface ServiceEntry {
  domain: string;
  services: Record<string, unknown>;
}

/** JSON-serializable automation config (id excluded — provided separately in URL). */
export type AutomationConfig = Record<string, unknown>;

export class HaClient {
  private readonly baseUrl: string;
  private readonly headers: Record<string, string>;

  constructor(config: HaConfig) {
    this.baseUrl = config.baseUrl.replace(/\/$/, "");
    this.headers = {
      Authorization: `Bearer ${config.token}`,
      "Content-Type": "application/json",
    };
  }

  private async request<T>(
    method: string,
    path: string,
    body?: unknown
  ): Promise<T> {
    const url = `${this.baseUrl}${path}`;
    const init: RequestInit = {
      method,
      headers: this.headers,
    };
    if (body !== undefined) {
      init.body = JSON.stringify(body);
    }

    const response = await fetch(url, init);

    if (!response.ok) {
      const text = await response.text().catch(() => "");
      throw new Error(
        `HA API error: ${response.status} ${response.statusText}${text ? ` — ${text}` : ""}`
      );
    }

    // DELETE returns 200 with {"result":"ok"}, no body content issues
    const contentType = response.headers.get("content-type") ?? "";
    if (contentType.includes("application/json")) {
      return (await response.json()) as T;
    }
    return {} as T;
  }

  /** Verify the HA instance is reachable and the token is valid. */
  async checkConnection(): Promise<{ message: string }> {
    return this.request<{ message: string }>("GET", "/api/");
  }

  /** Retrieve all entity states, optionally filtered by domain prefix. */
  async getStates(domain?: string): Promise<EntityState[]> {
    const states = await this.request<EntityState[]>("GET", "/api/states");
    if (!domain) return states;
    return states.filter((s) => s.entity_id.startsWith(`${domain}.`));
  }

  /** Retrieve the state of a single entity. */
  async getEntityState(entityId: string): Promise<EntityState> {
    return this.request<EntityState>("GET", `/api/states/${entityId}`);
  }

  /** Retrieve available services grouped by domain. */
  async getServices(): Promise<ServiceEntry[]> {
    return this.request<ServiceEntry[]>("GET", "/api/services");
  }

  /**
   * Create or update an automation in Home Assistant.
   *
   * Uses POST /api/config/automation/config/{id}.
   * HA writes the config to automations.yaml and reloads the automation immediately.
   * The `id` field must NOT be present inside `config` — it is conveyed in the URL.
   */
  async deployAutomation(
    id: string,
    config: AutomationConfig
  ): Promise<{ result: string }> {
    const body = { ...config };
    // Ensure no stale id leaks into the body; HA ignores it but keeps things clean.
    delete body["id"];
    return this.request<{ result: string }>(
      "POST",
      `/api/config/automation/config/${encodeURIComponent(id)}`,
      body
    );
  }

  /**
   * Delete an automation from Home Assistant by its id.
   * HA removes the entry from automations.yaml and unregisters the entity.
   */
  async deleteAutomation(id: string): Promise<{ result: string }> {
    return this.request<{ result: string }>(
      "DELETE",
      `/api/config/automation/config/${encodeURIComponent(id)}`
    );
  }
}
