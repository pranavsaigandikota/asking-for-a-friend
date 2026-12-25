import { cronJobs } from "convex/server";
import { internal } from "./_generated/api";

const crons = cronJobs();
crons.interval("delete old drafts", { minutes: 30 }, internal.drafts.sweep, {});

export default crons;
