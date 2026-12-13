// An action the rules refuse. `code` is a stable key the web app translates.
export class GameError extends Error {
  code: string;
  vars: Record<string, string | number>;
  constructor(code: string, vars: Record<string, string | number> = {}) {
    super(code);
    this.code = code;
    this.vars = vars;
  }
}
export const fail = (code: string, vars: Record<string, string | number> = {}): never => {
  throw new GameError(code, vars);
};
