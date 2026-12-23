import { describeNotificationRepositoryContract } from "../application/notification-repository.contract.js";
import { InMemoryNotificationRepository } from "./in-memory-notification-repository.js";

describeNotificationRepositoryContract("in-memory", () =>
  Promise.resolve({ repo: new InMemoryNotificationRepository(), cleanup: () => Promise.resolve() }),
);
