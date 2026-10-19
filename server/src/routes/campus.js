import { Router } from 'express';
import { Block, Category, SecurityOffice } from '../models/index.js';
import { ah } from '../utils/http.js';

// Public reference data: blocks, security offices and item categories.
const router = Router();

router.get(
  '/blocks',
  ah(async (_req, res) => {
    const blocks = await Block.find({ active: true })
      .populate('nearestOffice', 'name landmark location opensAt closesAt phone')
      .sort({ type: 1, name: 1 });
    res.json({ blocks });
  })
);

router.get(
  '/offices',
  ah(async (_req, res) => {
    const offices = await SecurityOffice.find({ active: true })
      .populate('block', 'name code')
      .sort({ name: 1 });
    res.json({ offices });
  })
);

router.get(
  '/categories',
  ah(async (_req, res) => {
    const categories = await Category.find({ active: true }).sort({ name: 1 });
    res.json({ categories });
  })
);

export default router;
