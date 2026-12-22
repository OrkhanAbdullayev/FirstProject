import { router } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';
import { Button, Empty, Icon, Type } from '@/components/ui';
import { formatDate } from '@/lib/dates';
import type { Ticket, Trip } from '@/lib/types';
import { color } from '@/theme';
import { MODES } from './labels';

export function TicketsTab({ trip, canEdit }: { trip: Trip; canEdit: boolean }) {
  return (
    <>
      {trip.tickets.length === 0 && (
        <Empty
          icon="ticket-confirmation-outline"
          title="No tickets yet"
          hint={canEdit ? 'Add a plane, train or bus ticket and it appears in the plan too.' : 'Tickets added to this trip will show here.'}
        />
      )}
      {trip.tickets.map((ticket) => (
        <TicketCard key={ticket.id} ticket={ticket} tripId={trip.id} canEdit={canEdit} />
      ))}
      {canEdit && (
        <Button
          label="Add ticket"
          icon="plus"
          onPress={() => router.push({ pathname: '/trip/[id]/ticket', params: { id: trip.id } })}
        />
      )}
    </>
  );
}

function TicketCard({ ticket, tripId, canEdit }: { ticket: Ticket; tripId: string; canEdit: boolean }) {
  const mode = MODES[ticket.mode];
  const details = [
    ['Number', ticket.number],
    ['Seat', ticket.seat],
    ['Booking', ticket.bookingRef],
  ].filter(([, value]) => value);
  return (
    <Pressable
      accessibilityRole={canEdit ? 'button' : undefined}
      disabled={!canEdit}
      onPress={() => router.push({ pathname: '/trip/[id]/ticket', params: { id: tripId, itemId: ticket.id } })}
      style={({ pressed }) => [styles.card, pressed && { opacity: 0.85 }]}>
      <View style={[styles.band, { backgroundColor: mode.tint }]}>
        <Icon name={mode.icon} size={20} tint="#FFFFFF" />
        <Type as="strong" tint="#FFFFFF" style={styles.flex} numberOfLines={1}>
          {ticket.carrier || mode.label}
        </Type>
        <Type as="strong" tint="#FFFFFF">
          {formatDate(ticket.departsAt.slice(0, 10))}
        </Type>
      </View>
      <View style={styles.route}>
        <End at={ticket.departsAt} place={ticket.origin} />
        <Icon name="arrow-right" size={24} tint={mode.tint} />
        <End at={ticket.arrivesAt} place={ticket.destination} sameDayAs={ticket.departsAt} />
      </View>
      {(details.length > 0 || ticket.notes !== '') && (
        <>
          <View style={styles.tear}>
            <View style={[styles.notch, { left: -9 }]} />
            <View style={styles.dashes} />
            <View style={[styles.notch, { right: -9 }]} />
          </View>
          <View style={styles.stub}>
            {details.length > 0 && (
              <View style={styles.details}>
                {details.map(([label, value]) => (
                  <View key={label}>
                    <Type as="small" tint={color.muted}>
                      {label}
                    </Type>
                    <Type as="heading" selectable>
                      {value}
                    </Type>
                  </View>
                ))}
              </View>
            )}
            {ticket.notes !== '' && <Type tint={color.muted}>{ticket.notes}</Type>}
          </View>
        </>
      )}
    </Pressable>
  );
}

function End({ at, place, sameDayAs }: { at: string | null; place: string; sameDayAs?: string }) {
  const date = at?.slice(0, 10);
  return (
    <View style={styles.flex}>
      <Type as="title" style={styles.time}>
        {at ? at.slice(11) : '--:--'}
      </Type>
      <Type as="strong">{place}</Type>
      {date && sameDayAs && date !== sameDayAs.slice(0, 10) && (
        <Type as="small" tint={color.muted}>
          {formatDate(date)}
        </Type>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  card: { borderRadius: 10, backgroundColor: color.card, overflow: 'hidden' },
  band: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 16, paddingVertical: 10 },
  route: { flexDirection: 'row', alignItems: 'center', gap: 14, padding: 16 },
  time: { fontSize: 36, lineHeight: 38 },
  tear: { height: 18, justifyContent: 'center' },
  dashes: { borderTopWidth: 1, borderStyle: 'dashed', borderColor: '#A9B0BC', marginHorizontal: 16 },
  notch: { position: 'absolute', width: 18, height: 18, borderRadius: 9, backgroundColor: color.floor },
  stub: { padding: 16, paddingTop: 8, gap: 10 },
  details: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 28, rowGap: 10 },
});
