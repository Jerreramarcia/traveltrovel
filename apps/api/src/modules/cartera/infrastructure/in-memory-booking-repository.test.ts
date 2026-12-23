import { describeBookingRepositoryContract } from "../application/booking-repository.contract.js";
import { InMemoryBookingRepository } from "./in-memory-booking-repository.js";

describeBookingRepositoryContract("memoria", () =>
  Promise.resolve({ repo: new InMemoryBookingRepository(), cleanup: () => Promise.resolve() }),
);
