import { promises } from "node:dns";

/**
 * RNode is Recipe Node
 */
interface RNode {
  /** add InputNode */
  addInputNode(): (node: RNode) => void;
  notify: () => Promise<boolean>;
  /** execute Node and return RNode Output*/
  execute: (input: unknown) => Promise<unknown>;
  evalDependNodes() : () => Promise<void>;
}



type NodeIOType = boolean | number | string | "path"


type ConstantNodeType = "script" | "path" | "enums";

interface ConstantRNode extends RNode {
  type: ConstantNodeType;
  value: string;
}

interface UserInputNode extends RNode{
  type : ConstantNodeType
  value : string
};
