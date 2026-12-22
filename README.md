# FileSure – Company Story Dashboard

A responsive company intelligence dashboard that transforms fictional company filing records into a simple, one-minute business story.

## Live Demo

https://pkrupali4425-lang.github.io/filesure-company-story/

## GitHub Repository

https://github.com/pkrupali4425-lang/filesure-company-story

## Features

- Company profile and filing overview.
- Financial performance dashboard.
- Revenue and profit visualization.
- Year-by-year company event timeline.
- Data-quality warnings and anomaly detection.
- Responsive layout for desktop and mobile devices.

## Technologies Used

- HTML5
- CSS3
- JavaScript
- Chart.js
- GitHub Pages

## Data Handling

The application uses the supplied fictional company filings JSON dataset.

It handles:
- Duplicate filing IDs.
- Revised financial statements.
- Mixed financial units, normalized to INR lakhs.
- Missing financial-year records.
- Inconsistent date formats.
- Loan filing chronology inconsistencies.
- Unusual financial changes.

Missing or inconsistent values are flagged for review rather than silently corrected or estimated.

## Run Locally

1. Clone this repository.
2. Open the project folder in VS Code.
3. Start a local server:

```bash
python -m http.server 8000
```

4. Open http://localhost:8000 in your browser.

## Disclaimer

The company and its records are fictional and provided for this assignment.