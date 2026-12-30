import { useLocalSearchParams } from "expo-router";
import { useTravelers } from "../../../src/features/grupo";
import { AddSheet } from "../../../src/features/medios";
import { PrivateScreen } from "../../../src/features/perfil";

export default function Route() {
  return (
    <PrivateScreen>
      <Add />
    </PrivateScreen>
  );
}

/** Cuántos viajeros lo verán llega de aquí: `medios` no conoce `grupo`. */
function Add() {
  const { tripId, dayNumber, stopId } = useLocalSearchParams<{
    tripId: string;
    dayNumber?: string;
    stopId?: string;
  }>();
  const { data } = useTravelers(tripId);
  return (
    <AddSheet
      tripId={tripId}
      dayNumber={dayNumber === undefined ? undefined : Number(dayNumber)}
      stopId={stopId}
      travelerCount={data?.members.length ?? null}
    />
  );
}
