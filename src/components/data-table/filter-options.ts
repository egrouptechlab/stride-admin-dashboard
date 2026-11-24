import { Children, isValidElement, type ReactElement, type ReactNode } from "react";

type OptionProps = { value?: string | number; children?: ReactNode };

/** An option's visible words, however JSX split them ("400200", " · ", "Stride Pay …"). */
function textOf(node: ReactNode): string {
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(textOf).join("");
  if (isValidElement<{ children?: ReactNode }>(node)) return textOf(node.props.children);
  return "";
}

/**
 * Reads a toolbar filter written like a native select: the empty option names "nothing chosen"
 * (`emptyLabel`), every other `<option>` is a choice. Anything that isn't an option is ignored.
 */
export function filterOptions(children: ReactNode): {
  emptyLabel: string;
  options: { value: string; label: string }[];
} {
  let emptyLabel = "All";
  const options: { value: string; label: string }[] = [];
  const visit = (nodes: ReactNode) =>
    Children.forEach(nodes, (node) => {
      if (!isValidElement(node)) return;
      if (node.type !== "option") return visit((node as ReactElement<OptionProps>).props.children);
      const { value, children: text } = (node as ReactElement<OptionProps>).props;
      const label = textOf(text).trim();
      if (value === "" || value === undefined) emptyLabel = label;
      else options.push({ value: String(value), label });
    });
  visit(children);
  return { emptyLabel, options };
}
