import type { ComponentPropsWithoutRef } from "react";

/** Shared table primitives; callers own columns, data and responsive placement. */
export function WorkspaceTableHeader({className = "", ...props}: ComponentPropsWithoutRef<"div">) {
  return <div {...props} className={`tp-table-header grid max-md:hidden text-xs font-light text-gray-600 ${className}`} />;
}
export function WorkspaceTableRow({className = "", ...props}: ComponentPropsWithoutRef<"div"> & {as?: "div" | "li"}) {
  const {as, ...rest} = props;
  const classes = `tp-table-row grid items-center ${className}`;
  return as === "li" ? <li {...rest as ComponentPropsWithoutRef<"li">} className={classes}/> : <div {...rest} className={classes}/>;
}
export function WorkspaceTableRows({as = "div", divided = true, className = "", ...props}: ComponentPropsWithoutRef<"div"> & {as?: "div" | "ul"; divided?: boolean}) {
  const classes = `tp-table-rows ${divided ? "divide-y divide-gray-100" : ""} ${className}`;
  return as === "ul" ? <ul {...props as ComponentPropsWithoutRef<"ul">} className={classes}/> : <div {...props} className={classes}/>;
}
