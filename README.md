# AeroFood

Simulação 3D, no estilo de jogo de simulação de vida, do agente de entregas de comida por drones no centro do Recife.

- Central de drones na Praça do Arsenal (Recife Antigo)
- Frota: 2 drones leves (2,5 kg) e 2 pesados com guincho (4,5 kg)
- Restaurantes reais do Recife Antigo e do Centro
- Relógio no horário de Brasília, com ciclo real de dia e noite (sol calculado para o Recife, pôr do sol, lua e luzes da cidade)

Site estático (HTML + JS + Three.js r160 em `vendor/`): não precisa de build.

## Rodar localmente

```
python3 -m http.server 8000
```

Abra http://localhost:8000 (ou http://localhost:8000/?low em computadores mais fracos).

## Publicar no Vercel

Add New → Project → importar este repositório → Framework Preset: **Other**, sem build command, output directory `.`.

Mais detalhes (controles, regras do despacho, restaurantes) em `COMO-ABRIR.txt`.
