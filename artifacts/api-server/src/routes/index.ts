import { Router, type IRouter } from "express";
import healthRouter from "./health";
import authRouter from "./auth";
import auctionsRouter from "./auctions";
import walletRouter from "./wallet";
import ordersRouter from "./orders";
import notificationsRouter from "./notifications";
import adminRouter from "./admin";

const router: IRouter = Router();

router.use(healthRouter);
router.use(authRouter);
router.use(auctionsRouter);
router.use(walletRouter);
router.use(ordersRouter);
router.use(notificationsRouter);
router.use(adminRouter);

export default router;
