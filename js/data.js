/* ------------------------------------------------------------------ *
 * AeroFood · dados da simulação
 * Restaurantes REAIS do Recife Antigo e do Centro do Recife.
 * O mapa 3D é estilizado/compactado: as posições respeitam a
 * vizinhança aproximada (Rua do Bom Jesus, Praça do Arsenal,
 * Av. Rio Branco e a outra margem do Capibaribe), não a escala real.
 * ------------------------------------------------------------------ */

// Frota: 5 drones — 3 leves (2,5 kg) e 2 pesados com guincho (4,5 kg)
export const FLEET = [
  { id: 'D-01', model: 'leve',   capacity: 2.5, color: 0xff7a1a, css: '#ff7a1a', speed: 13.5 },
  { id: 'D-02', model: 'leve',   capacity: 2.5, color: 0xffc233, css: '#f5b400', speed: 13.5 },
  { id: 'D-03', model: 'leve',   capacity: 2.5, color: 0xb05cd6, css: '#9b4dca', speed: 13.5 },
  { id: 'D-04', model: 'pesado', capacity: 4.5, color: 0x19b7a5, css: '#13a796', speed: 10.5 },
  { id: 'D-05', model: 'pesado', capacity: 4.5, color: 0x3d8bfd, css: '#3d8bfd', speed: 10.5 }
];

// Central de drones: Praça do Arsenal (Praça do Arsenal da Marinha), Recife Antigo
export const HUB_INFO = {
  name: 'Central AeroFood',
  place: 'Praça do Arsenal · Recife Antigo'
};

// Restaurantes reais. `anchor` = onde fica na cena estilizada.
// `kg` = faixa de peso dos pedidos (acima de 2,5 kg só os drones pesados levam).
export const RESTAURANTS = [
  {
    key: 'venda',
    name: 'Venda Bom Jesus',
    address: 'Rua do Bom Jesus · Recife Antigo',
    kind: 'Bar e restaurante',
    anchor: { row: 'bomJesusW', near: -44 },
    color: '#2e7d5b', facade: 0x8fd18a,
    kg: [0.8, 3.4]
  },
  {
    key: 'mamulengo',
    name: 'Bar Teatro Mamulengo',
    address: 'Praça do Arsenal · Recife Antigo',
    kind: 'Bar e petiscos',
    anchor: { row: 'arsenalN', near: -12 },
    color: '#8e3b7a', facade: 0xf2a7c3,
    kg: [0.6, 2.8]
  },
  {
    key: 'bodega',
    name: 'Bodega do Véio',
    address: 'R. Mariz e Barros × Av. Rio Branco · Recife Antigo',
    kind: 'Boteco · carne de sol',
    anchor: { row: 'rioBrancoS', near: 36 },
    color: '#b5432f', facade: 0xffd36e,
    kg: [1.2, 4.4]
  },
  {
    key: 'armazem',
    name: 'Armazém Rio Branco',
    address: 'Av. Rio Branco · Recife Antigo',
    kind: 'Comida regional',
    anchor: { row: 'rioBrancoS', near: -16 },
    color: '#1f5f99', facade: 0x9fd3f5,
    kg: [1.0, 4.2]
  },
  {
    key: 'leite',
    name: 'Restaurante Leite',
    address: 'Praça Joaquim Nabuco, 147 · Santo Antônio',
    kind: 'Desde 1882 · cozinha variada',
    anchor: { row: 'margemOeste', near: -24 },
    color: '#6d4c2f', facade: 0xf7e7c6,
    kg: [0.7, 3.0]
  },
  {
    key: 'saopedro',
    name: 'São Pedro Restaurante',
    address: 'Pátio de São Pedro · São José',
    kind: 'Peixes e frutos do mar',
    anchor: { row: 'margemOeste', near: 30 },
    color: '#0f6e8c', facade: 0xa8e6e0,
    kg: [1.4, 4.4]
  }
];

// Endereços de clientes (pontos de entrega). Os clientes são simulados.
export const CLIENT_STREETS = {
  bomJesusW: 'Rua do Bom Jesus',
  bomJesusE: 'Rua do Bom Jesus',
  guiaW: 'Rua da Guia',
  moedaE: 'Rua da Moeda',
  rioBrancoS: 'Av. Rio Branco',
  arsenalN: 'Praça do Arsenal',
  margemOeste: 'Cais de Santa Rita'
};

export const FIRST_NAMES = [
  'Ana', 'Bruno', 'Carla', 'Diego', 'Fernanda', 'Gustavo', 'Helena', 'Igor', 'Júlia',
  'Lucas', 'Mariana', 'Nathan', 'Paula', 'Rafael', 'Sofia', 'Thiago', 'Vitória', 'Yasmin'
];
