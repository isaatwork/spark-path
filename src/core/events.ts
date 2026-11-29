type Handler = (payload?: any) => void;

/** Tiny pub/sub. Event names use `domain:action`. */
class EventBus {
  private map = new Map<string, Set<Handler>>();
  on(name: string, fn: Handler) {
    if (!this.map.has(name)) this.map.set(name, new Set());
    this.map.get(name)!.add(fn);
    return () => this.map.get(name)?.delete(fn);
  }
  emit(name: string, payload?: unknown) {
    this.map.get(name)?.forEach((fn) => fn(payload));
  }
}

export const bus = new EventBus();

export const EV = {
  sessionChanged: 'session:changed',
  sessionLoaded: 'session:loaded',
  edgeTapped: 'board:edge',
  burned: 'sim:burn',
  shorted: 'sim:short',
  levelComplete: 'level:complete',
  placed: 'board:placed',
  /** time-domain step batch done (scope, live readouts); no rebuild */
  tick: 'sim:tick',
} as const;
