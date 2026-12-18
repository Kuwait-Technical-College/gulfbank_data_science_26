<p align="center">
  <img src="dashboard/public/media/team-logo.png" alt="Team logo" width="180">
</p>

# Gulf Bank Datathon 2026: Data Science Track

Main repository: <https://github.com/Kuwait-Technical-College/gulfbank_data_science_26>

Live dashboard (slides and the fraud and credit model dashboards): <https://plankton-app-bfiit.ondigitalocean.app/>

Preparation material for the data science track: the challenge brief, guides, a practice simulation and worked
solutions for both tasks.

| Folder | What it is |
|---|---|
| [challenge_data/](challenge_data) | The challenge description, participant manual and slides |
| [docs/](docs) | Beginner guides: glossary, data dictionary, task guides, scoring, rules and the day-of playbook |
| [simulation/](simulation) | A local, offline practice copy of the competition workspace with synthetic data |
| [solution_task_1/](solution_task_1) | Task 1 (credit early warning) solution |
| [solution_task_2/](solution_task_2) | Task 2 (fraud triage) plan and worked solution |
| [colab/](colab) | One notebook anyone can run in Google Colab: it trains both models, scores them with the organisers' scoring code and lets you change the settings |
| [dashboard/](dashboard) | The site we present from (Node.js, Express): the slides, plus React + MUI dashboards for both models (overview, fraud triage and credit early warning, each with a 3D explorer) |
| [external_best_practice_fraud.md](external_best_practice_fraud.md) | External best-practice review for fraud |

Start with [docs/README.md](docs/README.md).

## Run the site

The `package.json` is at the repository root (the Node.js server, the React + MUI dashboards and the presentation):

```bash
npm install
npm run server     # http://localhost:3000   (PORT=8080 npm run server to change the port)
npm run dev        # the same, restarted by nodemon whenever the server or the dashboard sources change
```

`npm start` is an alias of `npm run server`, which is what DigitalOcean runs. See [dashboard/README.md](dashboard/README.md) for the pages and the deployment steps.
