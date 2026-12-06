-- One active proposal per startup per problem.
-- WITHDRAWN and REJECTED are terminal, so a new proposal is allowed after either.
CREATE UNIQUE INDEX "proposals_one_active_per_startup_problem"
ON "proposals" ("problem_id", "startup_id")
WHERE "status" NOT IN ('WITHDRAWN', 'REJECTED');