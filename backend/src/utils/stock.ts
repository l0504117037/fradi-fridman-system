import Product from "../models/Product";

export type Undo = () => Promise<unknown>;

export const undoAll = async (undo: Undo[]) => {
  for (const step of undo.reverse()) await step();
};

// מוריד מוצר מהמלאי, ונכשל אם אין מספיק
export const takeProduct = async (id: unknown, quantity: number, undo: Undo[]) => {
  const taken = await Product.findOneAndUpdate({ _id: id, quantity: { $gte: quantity } }, { $inc: { quantity: -quantity } });
  if (!taken) throw new Error("אין מספיק יחידות מהמוצר במלאי");
  undo.push(() => Product.updateOne({ _id: id }, { $inc: { quantity } }));
  return taken;
};
