import { Request, Response } from "express";
import Employee from "../models/Employee";
import EmployeeMonthly from "../models/EmployeeMonthly";
import { updateWithBlanks, withoutBlanks } from "../utils/contact";
import { calcSalary, splitHours } from "../utils/salary";

// בודק את השדות של שעון הנוכחות והשכר, ומחזיר הודעת שגיאה או null
const validateBody = (body: any): string | null => {
  const { clockCode, handworkRate } = body ?? {};
  if (clockCode && !(typeof clockCode === "string" && /^\d{4}$/.test(clockCode))) {
    return "הקוד לשעון צריך להיות בדיוק 4 ספרות";
  }
  if (handworkRate !== undefined && !(typeof handworkRate === "number" && handworkRate >= 0)) {
    return "שכר לעבודות יד לא תקין";
  }
  return null;
};

const saveErrorMessage = (err: Error): string => {
  const dup = err as Error & { code?: number; keyPattern?: Record<string, unknown> };
  if (dup.code === 11000 && dup.keyPattern?.clockCode) return "הקוד כבר תפוס. יש לבחור קוד אחר";
  if (dup.code === 11000 && dup.keyPattern?.email) return "המייל כבר קיים אצל עובדת אחרת";
  return err.message;
};

// Create employee
export const createEmployee = async (req: Request, res: Response) => {
  try {
    const invalid = validateBody(req.body);
    if (invalid) return res.status(400).json({ error: invalid });

    const { clockCode, ...body } = req.body;
    const data = withoutBlanks(body, ["phone", "email"]);
    const employee = new Employee(clockCode ? { ...data, clockCode } : data);
    const saved = await employee.save();
    res.status(201).json(saved);
  } catch (err) {
    if (err instanceof Error) {
      res.status(400).json({ error: saveErrorMessage(err) });
    }
  }
};

// Get all employees
export const getEmployees = async (req: Request, res: Response) => {
  try {
    const { search } = req.query;
    const filter = search
      ? { $or: [
          { firstName: { $regex: search, $options: "i" } },
          { lastName:  { $regex: search, $options: "i" } },
          { phone:     { $regex: search, $options: "i" } },
          { email:     { $regex: search, $options: "i" } },
        ]}
      : {};
    const employees = await Employee.find(filter);
    res.json(employees);
  } catch (err) {
    if (err instanceof Error) {
      res.status(500).json({ error: err.message });
    }
  }
};

// Get employee by ID
export const getEmployeeById = async (req: Request, res: Response) => {
  try {
    const employee = await Employee.findById(req.params.id);
    if (!employee) {
      return res.status(404).json({ error: "Employee not found" });
    }
    res.json(employee);
  } catch (err) {
    if (err instanceof Error) {
      res.status(500).json({ error: err.message });
    }
  }
};

// Update employee
// export const updateEmployee = async (req: Request, res: Response) => {
//   try {
//     const updated = await Employee.findByIdAndUpdate(
//       req.params.id,
//       req.body,
//       { new: true }
//     );
//     if (!updated) {
//       return res.status(404).json({ error: "Employee not found" });
//     }
//     res.json(updated);
//   } catch (err) {
//     if (err instanceof Error) {
//       res.status(400).json({ error: err.message });
//     }
//   }
// };
export const updateEmployee = async (req: Request, res: Response) => {
  try {
    const invalid = validateBody(req.body);
    if (invalid) return res.status(400).json({ error: invalid });

    // קוד ריק = הסרת הקוד של העובדת
    const { clockCode, ...body } = req.body;
    const { $unset, ...data } = updateWithBlanks(body, ["phone", "email"]);
    const unset = { ...($unset as Record<string, 1>), ...(clockCode === "" || clockCode === null ? { clockCode: 1 } : {}) };
    const update = {
      ...data,
      ...(clockCode && { clockCode }),
      ...(Object.keys(unset).length > 0 && { $unset: unset }),
    };

    // קודם מעדכנים את פרטי העובד
    const updated = await Employee.findByIdAndUpdate(
      req.params.id,
      update,
      { new: true }
    );

    if (!updated) {
      return res.status(404).json({ error: "Employee not found" });
    }

    // אם השכר השעתי השתנה, מעדכנים את כל הרשומות החודשיות של העובד
    if (req.body.hourlyRate !== undefined || req.body.handworkRate !== undefined) {
      const records = await EmployeeMonthly.find({ employee: updated._id });
      for (const rec of records) {
        const { studioHours, handworkHours } = splitHours(rec);
        rec.salaryDue = calcSalary(updated, studioHours, handworkHours);
        await rec.save();
      }
    }

    res.json(updated);
  } catch (err) {
    if (err instanceof Error) res.status(400).json({ error: saveErrorMessage(err) });
  }
};

// Delete employee
export const deleteEmployee = async (req: Request, res: Response) => {
  try {
    const deleted = await Employee.findByIdAndDelete(req.params.id);
    if (!deleted) {
      return res.status(404).json({ error: "Employee not found" });
    }
    res.json({ message: "Employee deleted" });
  } catch (err) {
    if (err instanceof Error) {
      res.status(500).json({ error: err.message });
    }
  }
};
