import ts from "typescript-eslint";
export default ts.config(
  { ignores: [".work/**", "dist/**", "node_modules/**"] },
  ...ts.configs.recommended,
);
