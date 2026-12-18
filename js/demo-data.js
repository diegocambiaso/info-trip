export const DEMO_VAULT = {
  schemaVersion: 1,
  updatedAt: '2026-12-18T00:00:00.000Z',
  emergency: {
    fullName: 'Mateo Alejandro Ríos Mendoza',
    bloodType: 'O+',
    bloodTypeDetail: 'O+ (Positivo)',
    allergies: 'Penicilina, mariscos',
    medicalNotes: 'Ejemplo de demostración. Importa o crea tu bóveda cifrada para ver tus datos reales.',
    insurance: {
      provider: 'Asistencia Global Viajero',
      status: 'Activa',
      policyNumber: 'AGV-2026-884129',
      assistancePhone: '+34 910 000 112',
      assistanceLabel: 'Asistencia Seguro',
    },
    localEmergency: {
      label: 'Llamar a Emergencias (112)',
      phone: '112',
    },
    contacts: [
      {
        name: 'Laura Ríos',
        relation: 'Hermana',
        phone: '+57 300 555 0198',
      },
    ],
  },
  categories: [
    {
      id: 'general',
      title: 'Identificación general',
      defaultOpen: true,
      items: [
        { label: 'Nombre completo', value: 'Mateo Alejandro Ríos Mendoza', sensitive: true },
        { label: 'Pasaporte', value: 'AU8492017', sensitive: true },
        { label: 'Correo electrónico', value: 'mateo.rios.viajero@ejemplo.com', sensitive: true },
      ],
    },
    {
      id: 'italia',
      title: 'Italia',
      defaultOpen: true,
      items: [
        { label: 'Codice Fiscale', value: 'RISMTA92M14Z604K', sensitive: true },
        { label: 'Dirección en Roma', value: 'Via Nazionale 142, Int. 4, 00184 Roma', sensitive: true },
        { label: 'Móvil en Italia', value: '+39 340 555 0147', sensitive: true },
      ],
    },
    {
      id: 'colombia',
      title: 'Colombia',
      defaultOpen: true,
      items: [
        { label: 'NIT / RUT', value: '1.020.784.319-4', sensitive: true },
        { label: 'Dirección en Bogotá', value: 'Cra. 15 # 93-40, Apto 502, Bogotá', sensitive: true },
      ],
    },
    {
      id: 'empresas',
      title: 'Empresas (Ejemplo S.A.S.)',
      defaultOpen: false,
      items: [
        { label: 'Razón social', value: 'Comercial Ejemplo S.A.S.', sensitive: false },
        { label: 'NIT empresarial', value: '900.123.456-7', sensitive: true },
      ],
    },
  ],
};

export const EMPTY_VAULT_TEMPLATE = {
  schemaVersion: 1,
  updatedAt: '2026-12-18T00:00:00.000Z',
  emergency: {
    fullName: '',
    bloodType: '',
    bloodTypeDetail: '',
    allergies: '',
    medicalNotes: '',
    insurance: {
      provider: '',
      status: 'Activa',
      policyNumber: '',
      assistancePhone: '',
      assistanceLabel: 'Asistencia Seguro',
    },
    localEmergency: {
      label: 'Llamar a Emergencias (112)',
      phone: '112',
    },
    contacts: [
      {
        name: '',
        relation: '',
        phone: '',
      },
    ],
  },
  categories: [
    {
      id: 'general',
      title: 'Identificación general',
      defaultOpen: true,
      items: [
        { label: 'Nombre completo', value: '', sensitive: true },
        { label: 'Correo electrónico', value: '', sensitive: true },
      ],
    },
    {
      id: 'italia',
      title: 'Italia',
      defaultOpen: true,
      items: [
        { label: 'Codice Fiscale', value: '', sensitive: true },
        { label: 'Dirección en Italia', value: '', sensitive: true },
      ],
    },
    {
      id: 'colombia',
      title: 'Colombia',
      defaultOpen: true,
      items: [
        { label: 'NIT / RUT', value: '', sensitive: true },
        { label: 'Dirección en Colombia', value: '', sensitive: true },
      ],
    },
    {
      id: 'empresas',
      title: 'Empresas',
      defaultOpen: false,
      items: [],
    },
  ],
};

export function cloneVaultData(data) {
  return JSON.parse(JSON.stringify(data));
}
