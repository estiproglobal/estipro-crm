/* eslint-disable @next/next/no-img-element -- The two fixed-size vector logos are served unchanged. */
export function Brand({ large = false }: { large?: boolean }) {
  return (
    <div className={"brand" + (large ? " loginBrand" : "")}>
      {["primary", "reverse"].map((k) => (
        <img
          key={k}
          className={k}
          src={"/brand/estipro-logo-" + k + ".svg"}
          alt="Estipro Global"
          height={large ? 40 : 24}
        />
      ))}
      <b>CRM</b>
    </div>
  );
}
