import { useLocalSearchParams } from "expo-router";
import { InvitationNotice } from "../../src/features/grupo";
import { RegisterScreen } from "../../src/features/identidad";

// Con `?invitacion=<token>` (o una unión pendiente), el aviso «Te unirás a …» va sobre el
// formulario (boceto 85). `identidad` no importa `grupo`: la ruta junta las dos piezas.
export default function Route() {
  const { invitacion } = useLocalSearchParams<{ invitacion?: string }>();
  return <RegisterScreen notice={<InvitationNotice token={invitacion} />} />;
}
