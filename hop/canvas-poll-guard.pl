#!/usr/bin/perl

use strict;
use warnings;

my $path = shift @ARGV or die "usage: canvas-poll-guard.pl <canvas-svg.js>\n";

open(my $in, '<', $path) or die "canvas-svg.js: cannot read: $!\n";
my $js = do { local $/; <$in> };
close($in);

my @edits = (
    {
        name => 'in-flight guard',
        from => <<'FROM',
            fetch(this._serviceUrl(clientRev), { credentials: "same-origin" })
FROM
        to => <<'TO',
            var nowMs = Date.now();
            if (this._fetchInFlightAt && (nowMs - this._fetchInFlightAt) < 10000) {
                return;
            }
            this._fetchInFlightAt = nowMs;
            fetch(this._serviceUrl(clientRev), { credentials: "same-origin" })
TO
    },
    {
        name => 'in-flight release',
        from => <<'FROM',
                        console.debug("Hop canvas SVG fetch failed", err);
                    }
                });
FROM
        to => <<'TO',
                        console.debug("Hop canvas SVG fetch failed", err);
                    }
                })
                .finally(function () {
                    self._fetchInFlightAt = 0;
                });
TO
    },
);

for my $edit (@edits) {
    my $from = $edit->{from};
    my $count = () = $js =~ /\Q$from\E/g;
    die "canvas-svg.js: expected exactly 1 '$edit->{name}' site, found $count\n"
        unless $count == 1;
    $js =~ s/\Q$from\E/$edit->{to}/;
}

open(my $out, '>', $path) or die "canvas-svg.js: cannot write: $!\n";
print $out $js;
close($out);

print "canvas-svg.js: canvas poll in-flight guard applied\n";
