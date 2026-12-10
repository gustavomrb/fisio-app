import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { closeDb, resetTestDatabase } from "@/test/db";
import {
  createPatient,
  getPatientById,
  inactivatePatient,
  listPatients,
  reactivatePatient,
  updatePatient,
} from "@/services/patients";

describe("Serviço de Gestão de Pacientes (CRUD, busca/filtro e inativação segura)", () => {
  beforeEach(async () => {
    await resetTestDatabase();
  });

  afterAll(async () => {
    await closeDb();
  });

  it("cadastra um Paciente com status ativo e permite consultar e editar seus dados cadastrais", async () => {
    const created = await createPatient({
      name: "  Maria Eduarda Silva  ",
      phone: " (11) 99876-5432 ",
      address: " Av. Paulista, 1000 - Apto 42 ",
      notes: " Preferência por atendimento pela manhã. ",
    });

    expect(created.id).toBeTruthy();
    expect(created.name).toBe("Maria Eduarda Silva");
    expect(created.phone).toBe("(11) 99876-5432");
    expect(created.address).toBe("Av. Paulista, 1000 - Apto 42");
    expect(created.notes).toBe("Preferência por atendimento pela manhã.");
    expect(created.status).toBe("ativo");
    expect(created.inactivatedAt).toBeNull();

    const fetched = await getPatientById(created.id);
    expect(fetched).toEqual(created);

    const updated = await updatePatient(created.id, {
      name: "Maria E. Silva",
      phone: "(11) 91111-2222",
      address: "",
      notes: "Atualizou endereço para consultório.",
    });

    expect(updated.id).toBe(created.id);
    expect(updated.name).toBe("Maria E. Silva");
    expect(updated.phone).toBe("(11) 91111-2222");
    expect(updated.address).toBeNull();
    expect(updated.notes).toBe("Atualizou endereço para consultório.");
    expect(updated.status).toBe("ativo");
  });

  it("rejeita cadastro sem nome e edição de Paciente inexistente", async () => {
    await expect(createPatient({ name: "   " })).rejects.toThrow(/nome/i);

    await expect(
      updatePatient("id-inexistente", { name: "João" }),
    ).rejects.toThrow(/não encontrado/i);
  });

  it("filtra Pacientes por status (ativo/inativo) e busca por nome sem diferenciar maiúsculas", async () => {
    const ana = await createPatient({ name: "Ana Paula Costa" });
    const bruno = await createPatient({ name: "Bruno Henrique" });
    const carlos = await createPatient({ name: "Carlos Eduardo" });
    await inactivatePatient(carlos.id);

    const activeList = await listPatients({ status: "ativo" });
    expect(activeList.patients.map((p) => p.id)).toEqual([ana.id, bruno.id]);
    expect(activeList.counts).toEqual({ ativo: 2, inativo: 1 });

    const inactiveList = await listPatients({ status: "inativo" });
    expect(inactiveList.patients.map((p) => p.id)).toEqual([carlos.id]);
    expect(inactiveList.counts).toEqual({ ativo: 2, inativo: 1 });

    const searched = await listPatients({ status: "ativo", search: "paula" });
    expect(searched.patients.map((p) => p.id)).toEqual([ana.id]);

    const searchedInactive = await listPatients({
      status: "inativo",
      search: "EDUARDO",
    });
    expect(searchedInactive.patients.map((p) => p.id)).toEqual([carlos.id]);
  });

  it("inativa e reativa Paciente preservando integralmente o registro e seu histórico sem exclusão física", async () => {
    const patient = await createPatient({
      name: "Fernanda Lima",
      phone: "(21) 98888-7777",
      address: "Rua Barata Ribeiro, 200",
      notes: "Pós-operatório LCA.",
    });

    const inactivated = await inactivatePatient(patient.id);
    expect(inactivated.status).toBe("inativo");
    expect(inactivated.inactivatedAt).toBeInstanceOf(Date);
    expect(inactivated.phone).toBe("(21) 98888-7777");
    expect(inactivated.address).toBe("Rua Barata Ribeiro, 200");
    expect(inactivated.notes).toBe("Pós-operatório LCA.");

    // Registro continua acessível por ID e na listagem de inativos (sem exclusão física)
    const stillExists = await getPatientById(patient.id);
    expect(stillExists).not.toBeNull();
    expect(stillExists?.status).toBe("inativo");

    const activeList = await listPatients({ status: "ativo" });
    expect(activeList.patients).toHaveLength(0);

    const reactivated = await reactivatePatient(patient.id);
    expect(reactivated.status).toBe("ativo");
    expect(reactivated.inactivatedAt).toBeNull();
    expect(reactivated.notes).toBe("Pós-operatório LCA.");

    const activeAfterReactivation = await listPatients({ status: "ativo" });
    expect(activeAfterReactivation.patients.map((p) => p.id)).toEqual([
      patient.id,
    ]);
  });
});
