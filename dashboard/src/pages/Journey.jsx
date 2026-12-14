import { useMemo, useState } from 'react';
import Box from '@mui/material/Box';
import Stack from '@mui/material/Stack';
import ToggleButton from '@mui/material/ToggleButton';
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup';
import Typography from '@mui/material/Typography';
import CreditScoreOutlined from '@mui/icons-material/CreditScoreOutlined';
import GppMaybeOutlined from '@mui/icons-material/GppMaybeOutlined';

import { PageError, PageLoading } from '../components/DataState.jsx';
import JourneyFlow from '../components/JourneyFlow.jsx';
import PageHeader from '../components/PageHeader.jsx';
import { useDataset } from '../data.js';
import { creditJourney, fraudJourney } from '../journey/flows.js';
import { prepareCredit } from '../models/credit.js';
import { prepareFraud } from '../models/fraud.js';

const TEXT = {
  fraud: { title: 'The fraud journey', subtitle: 'From a card payment to money saved: the team can review only 0.5% of payments' },
  credit: { title: 'The credit journey', subtitle: 'From a month-end record to an early call: spot trouble six months ahead' },
};

export default function JourneyPage() {
  const [which, setWhich] = useState('fraud');
  const fraudData = useDataset('fraud');
  const creditData = useDataset('credit');
  const journeys = useMemo(() => (fraudData.data && creditData.data
    ? { fraud: fraudJourney(prepareFraud(fraudData.data)), credit: creditJourney(prepareCredit(creditData.data)) } : null), [fraudData.data, creditData.data]);
  const error = fraudData.error || creditData.error;
  if (error) return <PageError error={error} />;
  if (!journeys) return <PageLoading />;

  return (
    <Stack spacing={3}>
      <PageHeader
        title="How the models work, inside the bank"
        description="Follow one card payment, or one customer account, from the moment it happens to the money the bank keeps. Each box says who does the step: the customer, the bank's systems, our model, or the people on the bank's teams."
        chips={['Numbers from our checks on past data', 'Every signal uses only the past']}
        actions={(
          <ToggleButtonGroup exclusive size="small" color="primary" value={which} onChange={(_, v) => v && setWhich(v)} aria-label="Choose a journey">
            <ToggleButton value="fraud"><GppMaybeOutlined sx={{ mr: 1 }} fontSize="small" />Fraud</ToggleButton>
            <ToggleButton value="credit"><CreditScoreOutlined sx={{ mr: 1 }} fontSize="small" />Credit</ToggleButton>
          </ToggleButtonGroup>
        )}
      />
      <JourneyFlow journey={journeys[which]} title={TEXT[which].title} subtitle={TEXT[which].subtitle} />
      <Box>
        <Typography variant="caption" sx={{ color: 'text.secondary' }}>
          This shows how the models would sit in a bank's day. The saved amounts are measured on past data the models had not seen. The actions of the risk team (call, payment plan, lower limit) are the standard options; the data does not say how many customers each one rescues.
        </Typography>
      </Box>
    </Stack>
  );
}
