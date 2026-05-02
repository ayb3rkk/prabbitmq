import { Fragment, type ReactNode } from "react";

// Pretty-print JSON with syntax tokens matching the design's .code .{k,s,n,b,p,c}.
// Returns React nodes that render inside a <pre className="code">.

export const renderJSON = (obj: unknown, indent = 0): ReactNode => {
  const pad = " ".repeat(indent * 2);
  if (obj === null) return <span className="b">null</span>;
  if (typeof obj === "string") return <span className="s">"{obj}"</span>;
  if (typeof obj === "number") return <span className="n">{obj}</span>;
  if (typeof obj === "boolean") return <span className="b">{String(obj)}</span>;
  if (Array.isArray(obj)) {
    if (obj.length === 0) return <span className="p">[]</span>;
    return (
      <>
        <span className="p">[</span>
        {"\n"}
        {obj.map((v, i) => (
          <Fragment key={i}>
            {" ".repeat((indent + 1) * 2)}
            {renderJSON(v, indent + 1)}
            {i < obj.length - 1 ? <span className="p">,</span> : null}
            {"\n"}
          </Fragment>
        ))}
        {pad}
        <span className="p">]</span>
      </>
    );
  }
  if (typeof obj === "object") {
    const keys = Object.keys(obj as Record<string, unknown>);
    if (keys.length === 0) return <span className="p">{"{}"}</span>;
    return (
      <>
        <span className="p">{"{"}</span>
        {"\n"}
        {keys.map((k, i) => (
          <Fragment key={k}>
            {" ".repeat((indent + 1) * 2)}
            <span className="k">"{k}"</span>
            <span className="p">: </span>
            {renderJSON((obj as Record<string, unknown>)[k], indent + 1)}
            {i < keys.length - 1 ? <span className="p">,</span> : null}
            {"\n"}
          </Fragment>
        ))}
        {pad}
        <span className="p">{"}"}</span>
      </>
    );
  }
  return <span className="p">undefined</span>;
};
